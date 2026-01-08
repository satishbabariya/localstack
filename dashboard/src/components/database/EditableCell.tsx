/**
 * Editable Cell Component
 * 
 * Inline editable cell for the data table.
 * Supports different data types and provides visual feedback.
 */

import { useState, useRef, useEffect, useCallback, memo } from 'react'
import { cn } from '@/lib/utils'
import type { CellValue, Column } from './types'

interface EditableCellProps {
    /** Current cell value */
    value: CellValue
    /** Column definition */
    column: Column
    /** Whether cell is editable */
    editable?: boolean
    /** Whether this is a primary key column */
    isPrimaryKey?: boolean
    /** Called when value changes */
    onSave: (value: CellValue) => void
    /** Called when edit is cancelled */
    onCancel?: () => void
}

/**
 * Format value for display
 */
function formatDisplayValue(value: CellValue, _type: string): string {
    if (value === null) return ''
    if (value === undefined) return ''

    if (typeof value === 'boolean') {
        return value ? 'true' : 'false'
    }

    // Handle Uint8Array for BLOBs if they come as such, 
    // though JSON usually base64 encodes them.
    if (value instanceof Uint8Array) {
        return `[BLOB: ${value.length} bytes]`
    }

    if (typeof value === 'object') {
        try {
            return JSON.stringify(value)
        } catch {
            return '[Object]'
        }
    }

    return String(value)
}

/**
 * Parse input value based on column type
 */
function parseInputValue(input: string, type: string): CellValue {
    const upperType = type.toUpperCase()

    // Empty string becomes null
    if (input === '') {
        return null
    }

    // Integer types
    if (upperType.includes('INT')) {
        const num = parseInt(input, 10)
        return isNaN(num) ? null : num
    }

    // Real/float types
    if (upperType.includes('REAL') || upperType.includes('FLOAT') || upperType.includes('DOUBLE')) {
        const num = parseFloat(input)
        return isNaN(num) ? null : num
    }

    // Boolean
    if (upperType === 'BOOLEAN' || upperType === 'BOOL') {
        const lower = input.toLowerCase()
        if (lower === 'true' || lower === '1') return true
        if (lower === 'false' || lower === '0') return false
        return null
    }

    // Default to string
    return input
}

/**
 * Editable Cell Component
 */
export const EditableCell = memo(function EditableCell({
    value,
    column,
    editable = true,
    isPrimaryKey = false,
    onSave,
    onCancel,
}: EditableCellProps) {
    const [isEditing, setIsEditing] = useState(false)
    const [editValue, setEditValue] = useState('')
    const inputRef = useRef<HTMLInputElement>(null)

    const displayValue = formatDisplayValue(value, column.type)
    const isNull = value === null || value === undefined
    // For now, assuming BLOBs are not easily detectable unless typed specifically or passed as Uint8Array
    const isBlob = value instanceof Uint8Array || (column.type === 'BLOB' && typeof value === 'string') // Maybe base64 string
    const isAutoIncrement = isPrimaryKey && column.autoIncrement

    // Cannot edit auto-increment PKs or BLOBs inline easily
    const canEdit = editable && !isAutoIncrement && !isBlob

    // Start editing
    const startEditing = useCallback(() => {
        if (!canEdit) return
        setEditValue(displayValue)
        setIsEditing(true)
    }, [canEdit, displayValue])

    // Save changes
    const saveChanges = useCallback(() => {
        const parsedValue = parseInputValue(editValue, column.type)

        // Only save if value changed
        if (parsedValue !== value) {
            onSave(parsedValue)
        }

        setIsEditing(false)
    }, [editValue, column.type, value, onSave])

    // Cancel editing
    const cancelEditing = useCallback(() => {
        setIsEditing(false)
        setEditValue('')
        onCancel?.()
    }, [onCancel])

    // Handle keyboard
    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault()
            saveChanges()
        } else if (e.key === 'Escape') {
            e.preventDefault()
            cancelEditing()
        }
    }, [saveChanges, cancelEditing])

    // Focus input when editing starts
    useEffect(() => {
        if (isEditing && inputRef.current) {
            inputRef.current.focus()
            inputRef.current.select()
        }
    }, [isEditing])

    // Editing mode
    if (isEditing) {
        return (
            <input
                ref={inputRef}
                type="text"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={saveChanges}
                onKeyDown={handleKeyDown}
                className={cn(
                    'w-full px-2 py-1 -my-1 -mx-2',
                    'bg-background border border-primary rounded',
                    'text-xs font-mono',
                    'focus:outline-none focus:ring-2 focus:ring-primary/20'
                )}
            />
        )
    }

    // Display mode
    return (
        <div
            onDoubleClick={canEdit ? startEditing : undefined}
            className={cn(
                'px-1 py-0.5 rounded text-xs font-mono truncate min-h-5',
                'transition-colors duration-100',
                canEdit && 'cursor-text hover:bg-muted/50',
                isNull && 'text-muted-foreground italic',
                isBlob && 'text-muted-foreground',
                isPrimaryKey && 'font-semibold text-primary/80',
            )}
            title={canEdit ? 'Double-click to edit' : undefined}
        >
            {isNull ? (
                <span className="text-muted-foreground/60">NULL</span>
            ) : isBlob ? (
                <span className="text-muted-foreground">{displayValue}</span>
            ) : (
                displayValue
            )}
        </div>
    )
})

export default EditableCell
