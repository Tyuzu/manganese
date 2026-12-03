package main

import (
	"log/slog"
	"os"

	"nae/internal/app"
	"nae/internal/config"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.Default()
	if err != nil {
		logger.Error("startup_failed", "error", err.Error(), "component", "configuration")
		os.Exit(1)
	}
	if err := app.Start(cfg); err != nil {
		logger.Error("startup_failed", "error", err.Error(), "component", "server")
		os.Exit(1)
	}
}
