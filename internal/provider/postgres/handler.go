package postgres

import (
	"context"
	"fmt"
	"strings"

	connect "connectrpc.com/connect"
	databasev1 "github.com/localstack/localstack/gen/go/localstack/database/v1"
	"google.golang.org/protobuf/types/known/structpb"
)

// DatabaseServiceHandler implementation

func (p *PostgresProvider) ListDatabases(ctx context.Context, req *connect.Request[databasev1.ListDatabasesRequest]) (*connect.Response[databasev1.ListDatabasesResponse], error) {
	rows, err := p.pool.Query(ctx, "SELECT datname FROM pg_database WHERE datistemplate = false")
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	var databases []*databasev1.Database
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		databases = append(databases, &databasev1.Database{
			Id:       name,
			Name:     name,
			Provider: "postgres",
		})
	}

	return connect.NewResponse(&databasev1.ListDatabasesResponse{
		Databases: databases,
	}), nil
}

func (p *PostgresProvider) CreateDatabase(ctx context.Context, req *connect.Request[databasev1.CreateDatabaseRequest]) (*connect.Response[databasev1.Database], error) {
	_, err := p.pool.Exec(ctx, fmt.Sprintf("CREATE DATABASE %s", req.Msg.Name))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	db := &databasev1.Database{
		Id:       req.Msg.Name,
		Name:     req.Msg.Name,
		Provider: "postgres",
	}

	return connect.NewResponse(db), nil
}

func (p *PostgresProvider) GetDatabase(ctx context.Context, req *connect.Request[databasev1.GetDatabaseRequest]) (*connect.Response[databasev1.Database], error) {
	// For now just return if it exists in our map or query pg_database
	return connect.NewResponse(&databasev1.Database{
		Id:       req.Msg.Id,
		Name:     req.Msg.Id,
		Provider: "postgres",
	}), nil
}

func (p *PostgresProvider) DeleteDatabase(ctx context.Context, req *connect.Request[databasev1.DeleteDatabaseRequest]) (*connect.Response[databasev1.DeleteDatabaseResponse], error) {
	_, err := p.pool.Exec(ctx, fmt.Sprintf("DROP DATABASE %s", req.Msg.Id))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&databasev1.DeleteDatabaseResponse{}), nil
}

func (p *PostgresProvider) ListSchemas(ctx context.Context, req *connect.Request[databasev1.ListSchemasRequest]) (*connect.Response[databasev1.ListSchemasResponse], error) {
	rows, err := p.pool.Query(ctx, "SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT IN ('information_schema', 'pg_catalog')")
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	var schemas []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		schemas = append(schemas, name)
	}

	return connect.NewResponse(&databasev1.ListSchemasResponse{
		Schemas: schemas,
	}), nil
}

func (p *PostgresProvider) ListTables(ctx context.Context, req *connect.Request[databasev1.ListTablesRequest]) (*connect.Response[databasev1.ListTablesResponse], error) {
	schema := req.Msg.Schema
	if schema == "" {
		schema = "public"
	}

	query := `
		SELECT 
			relname as name,
			n_live_tup as row_count,
			pg_total_relation_size(relid) as size_bytes
		FROM pg_catalog.pg_stat_user_tables 
		WHERE schemaname = $1
	`
	rows, err := p.pool.Query(ctx, query, schema)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	var tables []*databasev1.Table
	for rows.Next() {
		var t databasev1.Table
		if err := rows.Scan(&t.Name, &t.RowCount, &t.SizeBytes); err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		tables = append(tables, &t)
	}

	return connect.NewResponse(&databasev1.ListTablesResponse{
		Tables: tables,
	}), nil
}

func (p *PostgresProvider) getPrimaryKey(ctx context.Context, table string) (string, error) {
	query := `
		SELECT a.attname
		FROM   pg_index i
		JOIN   pg_attribute a ON a.attrelid = i.indrelid
			 AND a.attnum = ANY(i.indkey)
		WHERE  i.indrelid = $1::regclass
		AND    i.indisprimary
	`
	var pk string
	err := p.pool.QueryRow(ctx, query, table).Scan(&pk)
	if err != nil {
		return "", err
	}
	return pk, nil
}

func (p *PostgresProvider) GetTable(ctx context.Context, req *connect.Request[databasev1.GetTableRequest]) (*connect.Response[databasev1.Table], error) {
	pk, _ := p.getPrimaryKey(ctx, req.Msg.Table)

	query := `
		SELECT 
			column_name, 
			data_type, 
			is_nullable, 
			column_default
		FROM information_schema.columns 
		WHERE table_name = $1 AND table_schema = 'public'
	`
	rows, err := p.pool.Query(ctx, query, req.Msg.Table)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	var columns []*databasev1.Column
	for rows.Next() {
		var col databasev1.Column
		var nullable string
		var def *string
		if err := rows.Scan(&col.Name, &col.Type, &nullable, &def); err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		col.Nullable = nullable == "YES"
		col.PrimaryKey = col.Name == pk
		if def != nil {
			col.DefaultValue = def
		}
		columns = append(columns, &col)
	}

	// Get stats
	var rowCount int64
	var sizeBytes int64
	err = p.pool.QueryRow(ctx, `
		SELECT n_live_tup, pg_total_relation_size(relid)
		FROM pg_catalog.pg_stat_user_tables
		WHERE schemaname = 'public' AND relname = $1
	`, req.Msg.Table).Scan(&rowCount, &sizeBytes)
	if err != nil {
		// Just ignore stats error, table might be empty or new
		rowCount = 0
		sizeBytes = 0
	}

	return connect.NewResponse(&databasev1.Table{
		Name:      req.Msg.Table,
		Columns:   columns,
		RowCount:  rowCount,
		SizeBytes: sizeBytes,
	}), nil
}

func (p *PostgresProvider) ExecuteQuery(ctx context.Context, req *connect.Request[databasev1.ExecuteQueryRequest]) (*connect.Response[databasev1.QueryResult], error) {
	rows, err := p.pool.Query(ctx, req.Msg.Sql)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	defer rows.Close()

	fieldDescriptions := rows.FieldDescriptions()
	columns := make([]string, len(fieldDescriptions))
	for i, fd := range fieldDescriptions {
		columns[i] = string(fd.Name)
	}

	var resultRows []*databasev1.Row
	for rows.Next() {
		values, err := rows.Values()
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}

		rowMap := make(map[string]*structpb.Value)
		for i, v := range values {
			if v == nil {
				// Omit nil values from the map to avoid "map value null" JSON decoding errors in frontend
				continue
			}
			sv, err := structpb.NewValue(v)
			if err != nil {
				// Fallback to string representation if direct conversion fails
				sv = structpb.NewStringValue(fmt.Sprintf("%v", v))
			}
			rowMap[columns[i]] = sv
		}
		resultRows = append(resultRows, &databasev1.Row{
			Columns: rowMap,
		})
	}

	return connect.NewResponse(&databasev1.QueryResult{
		Columns: columns,
		Rows:    resultRows,
	}), nil
}

func (p *PostgresProvider) StreamQueryHistory(ctx context.Context, req *connect.Request[databasev1.StreamQueryHistoryRequest], stream *connect.ServerStream[databasev1.QueryHistoryEntry]) error {
	return connect.NewError(connect.CodeUnimplemented, nil)
}

// TableDataServiceHandler implementation

func (p *PostgresProvider) ListRows(ctx context.Context, req *connect.Request[databasev1.ListRowsRequest]) (*connect.Response[databasev1.ListRowsResponse], error) {
	// Basic implementation of listing rows
	query := fmt.Sprintf("SELECT * FROM %s LIMIT %d OFFSET %d", req.Msg.Table, req.Msg.PageSize, (req.Msg.Page-1)*req.Msg.PageSize)
	if req.Msg.PageSize == 0 {
		query = fmt.Sprintf("SELECT * FROM %s LIMIT 50", req.Msg.Table)
	}

	rows, err := p.pool.Query(ctx, query)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	fieldDescriptions := rows.FieldDescriptions()
	columns := make([]string, len(fieldDescriptions))
	for i, fd := range fieldDescriptions {
		columns[i] = string(fd.Name)
	}

	var resultRows []*databasev1.Row
	for rows.Next() {
		values, err := rows.Values()
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}

		rowMap := make(map[string]*structpb.Value)
		for i, v := range values {
			if v == nil {
				// Omit nil values from the map to avoid "map value null" JSON decoding errors
				continue
			}
			sv, err := structpb.NewValue(v)
			if err != nil {
				sv = structpb.NewStringValue(fmt.Sprintf("%v", v))
			}
			rowMap[columns[i]] = sv
		}
		resultRows = append(resultRows, &databasev1.Row{
			Columns: rowMap,
		})
	}

	return connect.NewResponse(&databasev1.ListRowsResponse{
		Rows: resultRows,
	}), nil
}

func (p *PostgresProvider) GetRow(ctx context.Context, req *connect.Request[databasev1.GetRowRequest]) (*connect.Response[databasev1.Row], error) {
	return nil, connect.NewError(connect.CodeUnimplemented, nil)
}

func (p *PostgresProvider) CreateRow(ctx context.Context, req *connect.Request[databasev1.CreateRowRequest]) (*connect.Response[databasev1.Row], error) {
	if len(req.Msg.Data) == 0 {
		return nil, connect.NewError(connect.CodeInvalidArgument, fmt.Errorf("no data provided"))
	}

	cols := make([]string, 0, len(req.Msg.Data))
	vals := make([]interface{}, 0, len(req.Msg.Data))
	placeholders := make([]string, 0, len(req.Msg.Data))
	i := 1

	for k, v := range req.Msg.Data {
		cols = append(cols, k)
		vals = append(vals, v.AsInterface())
		placeholders = append(placeholders, fmt.Sprintf("$%d", i))
		i++
	}

	query := fmt.Sprintf("INSERT INTO %s (%s) VALUES (%s) RETURNING *",
		req.Msg.Table,
		strings.Join(cols, ", "),
		strings.Join(placeholders, ", "))

	rows, err := p.pool.Query(ctx, query, vals...)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	if !rows.Next() {
		return nil, connect.NewError(connect.CodeInternal, fmt.Errorf("failed to create row"))
	}

	// Inline scanning logic
	fieldDescriptions := rows.FieldDescriptions()
	columns := make([]string, len(fieldDescriptions))
	for i, fd := range fieldDescriptions {
		columns[i] = string(fd.Name)
	}

	values, err := rows.Values()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	rowMap := make(map[string]*structpb.Value)
	for i, v := range values {
		sv, err := structpb.NewValue(v)
		if err != nil {
			sv = structpb.NewStringValue(fmt.Sprintf("%v", v))
		}
		rowMap[columns[i]] = sv
	}

	return connect.NewResponse(&databasev1.Row{
		Columns: rowMap,
	}), nil
}

func (p *PostgresProvider) UpdateRow(ctx context.Context, req *connect.Request[databasev1.UpdateRowRequest]) (*connect.Response[databasev1.Row], error) {
	pkCol, err := p.getPrimaryKey(ctx, req.Msg.Table)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, fmt.Errorf("table has no primary key"))
	}

	setParts := make([]string, 0, len(req.Msg.Data))
	vals := make([]interface{}, 0, len(req.Msg.Data)+1)
	i := 1

	for k, v := range req.Msg.Data {
		setParts = append(setParts, fmt.Sprintf("%s = $%d", k, i))
		vals = append(vals, v.AsInterface())
		i++
	}

	// Add PK value at the end
	vals = append(vals, req.Msg.PrimaryKey)
	query := fmt.Sprintf("UPDATE %s SET %s WHERE %s::text = $%d RETURNING *",
		req.Msg.Table,
		strings.Join(setParts, ", "),
		pkCol, i)

	rows, err := p.pool.Query(ctx, query, vals...)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	if !rows.Next() {
		return nil, connect.NewError(connect.CodeNotFound, fmt.Errorf("row not found"))
	}

	// Inline scanning logic
	fieldDescriptions := rows.FieldDescriptions()
	columns := make([]string, len(fieldDescriptions))
	for i, fd := range fieldDescriptions {
		columns[i] = string(fd.Name)
	}

	values, err := rows.Values()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	rowMap := make(map[string]*structpb.Value)
	for i, v := range values {
		sv, err := structpb.NewValue(v)
		if err != nil {
			sv = structpb.NewStringValue(fmt.Sprintf("%v", v))
		}
		rowMap[columns[i]] = sv
	}

	return connect.NewResponse(&databasev1.Row{
		Columns: rowMap,
	}), nil
}

func (p *PostgresProvider) DeleteRows(ctx context.Context, req *connect.Request[databasev1.DeleteRowsRequest]) (*connect.Response[databasev1.DeleteRowsResponse], error) {
	pkCol, err := p.getPrimaryKey(ctx, req.Msg.Table)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, fmt.Errorf("table has no primary key"))
	}

	// Simple loop implementation, optimized batch delete with ANY($1) would be better
	var deleted int64
	for _, pkVal := range req.Msg.PrimaryKeys {
		tag, err := p.pool.Exec(ctx, fmt.Sprintf("DELETE FROM %s WHERE %s::text = $1", req.Msg.Table, pkCol), pkVal)
		if err == nil {
			deleted += tag.RowsAffected()
		}
	}

	return connect.NewResponse(&databasev1.DeleteRowsResponse{
		DeletedCount: deleted,
	}), nil
}

func (p *PostgresProvider) GenerateDummyData(ctx context.Context, req *connect.Request[databasev1.GenerateDummyDataRequest]) (*connect.Response[databasev1.GenerateDummyDataResponse], error) {
	return connect.NewResponse(&databasev1.GenerateDummyDataResponse{}), nil
}

func (p *PostgresProvider) GetAutocomplete(ctx context.Context, req *connect.Request[databasev1.GetAutocompleteRequest]) (*connect.Response[databasev1.AutocompleteResponse], error) {
	// Query all columns for all tables in public schema
	query := `
		SELECT table_name, column_name 
		FROM information_schema.columns 
		WHERE table_schema = 'public'
	`
	rows, err := p.pool.Query(ctx, query)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer rows.Close()

	tableMap := make(map[string][]string)
	for rows.Next() {
		var tableName, columnName string
		if err := rows.Scan(&tableName, &columnName); err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		tableMap[tableName] = append(tableMap[tableName], columnName)
	}

	tables := make([]string, 0, len(tableMap))
	columns := make(map[string]*databasev1.StringList)

	for t, cols := range tableMap {
		tables = append(tables, t)
		columns[t] = &databasev1.StringList{
			Values: cols,
		}
	}

	return connect.NewResponse(&databasev1.AutocompleteResponse{
		Tables:  tables,
		Columns: columns,
	}), nil
}

func (p *PostgresProvider) ExplainQuery(ctx context.Context, req *connect.Request[databasev1.ExplainQueryRequest]) (*connect.Response[databasev1.ExplainQueryResponse], error) {
	return nil, connect.NewError(connect.CodeUnimplemented, nil)
}
