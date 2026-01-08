//go:build embed

package main

import (
	"embed"
	"io/fs"
	"log/slog"
)

//go:embed dist/*
var distFS embed.FS

func getFrontendFS() (fs.FS, error) {
	slog.Info("Serving embedded frontend assets")
	// "dist" is the directory we cp'd into cmd/server/dist.
	// But we use "dist/*" pattern.
	// fs.Sub(distFS, "dist") should work.
	return fs.Sub(distFS, "dist")
}
