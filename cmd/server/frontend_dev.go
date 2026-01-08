//go:build !embed

package main

import (
	"io/fs"
	"log/slog"
)

func getFrontendFS() (fs.FS, error) {
	slog.Info("Running in dev mode (no embedded frontend)")
	return nil, nil
}
