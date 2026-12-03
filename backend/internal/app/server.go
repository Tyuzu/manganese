package app

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"nae/internal/config"
	"nae/internal/handlers"
	apihttp "nae/internal/http"
)

// Start boots the HTTP server and shuts it down gracefully on termination signals.
func Start(cfg config.Config) error {
	handlers.ConfigureExportLifecycle(cfg.ExportJobTTL)
	addr := fmt.Sprintf("%s:%s", cfg.Host, cfg.Port)
	httpServer := apihttp.NewRouter(cfg)

	srv := &http.Server{
		Addr:              addr,
		Handler:           httpServer,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		<-ctx.Done()
		slog.Info("shutdown_started", "signal", "termination")
		handlers.ShutdownExports()

		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			slog.Error("shutdown_failed", "component", "server", "error", err.Error())
		}
	}()

	slog.Info("server_started", "address", addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("listen on %s: %w", addr, err)
	}
	if err := ctx.Err(); err != nil {
		return nil
	}
	return nil
}
