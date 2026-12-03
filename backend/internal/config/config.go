package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config contains the runtime server settings for the application.
type Config struct {
	Host              string
	Port              string
	JWTSecret         string
	AuthCookieName    string
	TokenTTL          time.Duration
	CookieSecure      bool
	CookieDomain      string
	AllowedOrigins    map[string]bool
	Environment       string
	MaxRequestBytes   int64
	FFmpegTimeout     time.Duration
	ExportJobTTL      time.Duration
	DatabaseURL       string
	RefreshTokenTTL   time.Duration
	LoginMaxAttempts  int
	LoginLockDuration time.Duration
	AdminUsername     string
	AdminPassword     string
	AdminPasswordHash string
}

func env(name, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(name)); value != "" {
		return value
	}
	return fallback
}

// Default loads configuration from environment variables.
func Default() (Config, error) {
	envFiles := []string{".env", "backend/.env", "../.env"}
	loaded := false
	for _, envFile := range envFiles {
		if _, err := os.Stat(envFile); err == nil {
			if err := godotenv.Load(envFile); err != nil {
				return Config{}, fmt.Errorf("failed to load %s: %w", envFile, err)
			}
			loaded = true
			break
		}
	}
	_ = loaded

	ttlMinutes, err := strconv.Atoi(env("AUTH_TOKEN_TTL_MINUTES", "60"))
	if err != nil || ttlMinutes <= 0 {
		return Config{}, fmt.Errorf("AUTH_TOKEN_TTL_MINUTES must be a positive integer")
	}

	environment := env("ENVIRONMENT", "development")
	secure, err := strconv.ParseBool(env("AUTH_COOKIE_SECURE", "false"))
	if err != nil {
		return Config{}, fmt.Errorf("AUTH_COOKIE_SECURE must be true or false")
	}
	if strings.EqualFold(environment, "production") {
		secure = true
	}

	secret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if secret == "" {
		return Config{}, fmt.Errorf("JWT_SECRET is required")
	}
	if strings.EqualFold(environment, "production") && len(secret) < 32 {
		return Config{}, fmt.Errorf("JWT_SECRET must contain at least 32 characters in production")
	}

	username := env("AUTH_ADMIN_USERNAME", "")
	passwordHash := strings.TrimSpace(os.Getenv("AUTH_ADMIN_PASSWORD_HASH"))
	password := os.Getenv("AUTH_ADMIN_PASSWORD")
	if username == "" || (passwordHash == "" && password == "") {
		return Config{}, fmt.Errorf("AUTH_ADMIN_USERNAME and either AUTH_ADMIN_PASSWORD_HASH or AUTH_ADMIN_PASSWORD are required")
	}

	allowedOrigins := make(map[string]bool)
	for _, origin := range strings.Split(env("CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:5173"), ",") {
		origin = strings.TrimSpace(origin)
		if origin != "" {
			allowedOrigins[origin] = true
		}
	}

	maxRequestBytes, err := strconv.ParseInt(env("MAX_REQUEST_BYTES", "125829120"), 10, 64)
	if err != nil || maxRequestBytes <= 0 {
		return Config{}, fmt.Errorf("MAX_REQUEST_BYTES must be a positive integer")
	}

	ffmpegTimeoutMinutes, err := strconv.Atoi(env("FFMPEG_TIMEOUT_MINUTES", "5"))
	if err != nil || ffmpegTimeoutMinutes <= 0 {
		return Config{}, fmt.Errorf("FFMPEG_TIMEOUT_MINUTES must be a positive integer")
	}

	exportJobTTLHours, err := strconv.Atoi(env("EXPORT_JOB_TTL_HOURS", "24"))
	if err != nil || exportJobTTLHours <= 0 {
		return Config{}, fmt.Errorf("EXPORT_JOB_TTL_HOURS must be a positive integer")
	}

	refreshTokenTTLMinutes, err := strconv.Atoi(env("REFRESH_TOKEN_TTL_MINUTES", "60"))
	if err != nil || refreshTokenTTLMinutes <= 0 {
		return Config{}, fmt.Errorf("REFRESH_TOKEN_TTL_MINUTES must be a positive integer")
	}

	loginMaxAttempts, err := strconv.Atoi(env("LOGIN_MAX_ATTEMPTS", "5"))
	if err != nil || loginMaxAttempts <= 0 {
		return Config{}, fmt.Errorf("LOGIN_MAX_ATTEMPTS must be a positive integer")
	}

	loginLockDurationMinutes, err := strconv.Atoi(env("LOGIN_LOCK_DURATION_MINUTES", "5"))
	if err != nil || loginLockDurationMinutes <= 0 {
		return Config{}, fmt.Errorf("LOGIN_LOCK_DURATION_MINUTES must be a positive integer")
	}

	return Config{
		Host:              env("HOST", "localhost"),
		Port:              env("PORT", "4000"),
		JWTSecret:         secret,
		AuthCookieName:    env("AUTH_COOKIE_NAME", "dolomite_auth"),
		TokenTTL:          time.Duration(ttlMinutes) * time.Minute,
		CookieSecure:      secure,
		CookieDomain:      strings.TrimSpace(os.Getenv("AUTH_COOKIE_DOMAIN")),
		AllowedOrigins:    allowedOrigins,
		Environment:       environment,
		MaxRequestBytes:   maxRequestBytes,
		FFmpegTimeout:     time.Duration(ffmpegTimeoutMinutes) * time.Minute,
		ExportJobTTL:      time.Duration(exportJobTTLHours) * time.Hour,
		DatabaseURL:       strings.TrimSpace(os.Getenv("DATABASE_URL")),
		RefreshTokenTTL:   time.Duration(refreshTokenTTLMinutes) * time.Minute,
		LoginMaxAttempts:  loginMaxAttempts,
		LoginLockDuration: time.Duration(loginLockDurationMinutes) * time.Minute,
		AdminUsername:     username,
		AdminPassword:     password,
		AdminPasswordHash: passwordHash,
	}, nil
}
