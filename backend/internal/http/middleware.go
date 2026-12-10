package httpx

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"nae/internal/config"

	"github.com/golang-jwt/jwt/v5"
	"github.com/julienschmidt/httprouter"
	"golang.org/x/crypto/bcrypt"
)

type visitor struct {
	lastSeen time.Time
	tokens   float64
}

const (
	rateLimitCapacity = 30.0
	rateLimitRefill   = 1.0 / 2.0 // one token every two seconds
	rateLimitIdleTTL  = 10 * time.Minute
)

var (
	visitors       = make(map[string]*visitor)
	mu             sync.Mutex
	accountMu      sync.RWMutex
	accounts       = make(map[string]accountRecord)
	logger         = slog.New(slog.NewJSONHandler(os.Stdout, nil))
	requestTotal   atomic.Uint64
	errorTotal     atomic.Uint64
	activeRequests atomic.Int64
)

type accountRecord struct {
	passwordHash []byte
	roles        []string
}

func clientIP(r *http.Request) string {
	if forwarded := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); forwarded != "" {
		return strings.TrimSpace(strings.Split(forwarded, ",")[0])
	}
	if host, _, found := strings.Cut(r.RemoteAddr, ":"); found {
		return host
	}
	return r.RemoteAddr
}

func newRequestID() string {
	var bytes [16]byte
	if _, err := rand.Read(bytes[:]); err == nil {
		return hex.EncodeToString(bytes[:])
	}
	return strconv.FormatInt(time.Now().UnixNano(), 16)
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

// RateLimit applies a token bucket and periodically removes inactive visitors.
func RateLimit(next http.Handler) http.Handler {
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for now := range ticker.C {
			mu.Lock()
			for ip, v := range visitors {
				if now.Sub(v.lastSeen) > rateLimitIdleTTL {
					delete(visitors, ip)
				}
			}
			mu.Unlock()
		}
	}()

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := clientIP(r)
		now := time.Now()

		mu.Lock()
		v, exists := visitors[ip]
		if !exists {
			v = &visitor{lastSeen: now, tokens: rateLimitCapacity}
			visitors[ip] = v
		} else {
			elapsed := now.Sub(v.lastSeen).Seconds()
			v.tokens = min(rateLimitCapacity, v.tokens+elapsed*rateLimitRefill)
			v.lastSeen = now
		}
		if v.tokens < 1 {
			mu.Unlock()
			retryAfter := int((1-v.tokens)/rateLimitRefill) + 1
			w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
			writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "Too many requests"})
			return
		}
		v.tokens--
		mu.Unlock()

		next.ServeHTTP(w, r)
	})
}

// CORS adds the CORS headers required by the frontend.
func CORS(allowedOrigins map[string]bool, environment string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			if allowedOrigins[origin] {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Vary", "Origin")
			} else if strings.EqualFold(environment, "production") {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "Origin is not allowed"})
				return
			}
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Origin, Content-Type, Authorization, X-Requested-With, Accept")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type authClaims struct {
	Username string   `json:"username"`
	Roles    []string `json:"roles"`
	jwt.RegisteredClaims
}

func createToken(cfg config.Config, username string) (string, error) {
	return createTokenWithRoles(cfg, username, []string{"admin", "user"})
}

func createTokenWithRoles(cfg config.Config, username string, roles []string) (string, error) {
	now := time.Now()
	claims := authClaims{Username: username, Roles: roles, RegisteredClaims: jwt.RegisteredClaims{
		Subject:   username,
		Issuer:    "dolomite",
		IssuedAt:  jwt.NewNumericDate(now),
		NotBefore: jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(cfg.TokenTTL)),
	}}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(cfg.JWTSecret))
}

func setAuthCookie(w http.ResponseWriter, cfg config.Config, token string) {
	cookie := &http.Cookie{Name: cfg.AuthCookieName, Value: token, Path: "/", HttpOnly: true, Secure: cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: int(cfg.TokenTTL.Seconds()), Expires: time.Now().Add(cfg.TokenTTL)}
	if cfg.CookieDomain != "" {
		cookie.Domain = cfg.CookieDomain
	}
	http.SetCookie(w, cookie)
}

// Login verifies configured or registered credentials and establishes an HttpOnly session cookie.
func Login(cfg config.Config) httprouter.Handle {
	return func(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
		var credentials struct {
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := json.NewDecoder(r.Body).Decode(&credentials); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request"})
			return
		}

		username := normalizeUsername(credentials.Username)
		if username == "" || credentials.Password == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Invalid username or password"})
			return
		}

		var handle string
		var roles []string

		if strings.EqualFold(username, normalizeUsername(cfg.AdminUsername)) {
			usernameOK := subtle.ConstantTimeCompare([]byte(username), []byte(normalizeUsername(cfg.AdminUsername))) == 1
			passwordOK := false
			if cfg.AdminPasswordHash != "" {
				passwordOK = bcrypt.CompareHashAndPassword([]byte(cfg.AdminPasswordHash), []byte(credentials.Password)) == nil
			} else if cfg.AdminPassword != "" {
				passwordOK = subtle.ConstantTimeCompare([]byte(credentials.Password), []byte(cfg.AdminPassword)) == 1
			}
			if !usernameOK || !passwordOK {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Invalid username or password"})
				return
			}
			handle = cfg.AdminUsername
			roles = []string{"admin", "user"}
		} else {
			account, ok := verifyAccount(username, credentials.Password)
			if !ok {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Invalid username or password"})
				return
			}
			handle = username
			roles = account.roles
		}

		token, err := createTokenWithRoles(cfg, handle, roles)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Could not create session"})
			return
		}
		setAuthCookie(w, cfg, token)
		writeJSON(w, http.StatusOK, map[string]any{"handle": handle, "roles": roles})
	}
}

func Logout(cfg config.Config) httprouter.Handle {
	return func(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
		cookie := &http.Cookie{Name: cfg.AuthCookieName, Value: "", Path: "/", HttpOnly: true, Secure: cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: -1, Expires: time.Unix(1, 0)}
		if cfg.CookieDomain != "" {
			cookie.Domain = cfg.CookieDomain
		}
		http.SetCookie(w, cookie)
		writeJSON(w, 200, map[string]string{"status": "logged out"})
	}
}

// Auth validates a signed, unexpired JWT from an HttpOnly cookie or bearer header.
func Auth(cfg config.Config) func(httprouter.Handle) httprouter.Handle {
	return func(next httprouter.Handle) httprouter.Handle {
		return func(w http.ResponseWriter, r *http.Request, ps httprouter.Params) {
			tokenString := ""
			if cookie, err := r.Cookie(cfg.AuthCookieName); err == nil {
				tokenString = cookie.Value
			}
			if tokenString == "" {
				if authHeader := r.Header.Get("Authorization"); strings.HasPrefix(authHeader, "Bearer ") {
					tokenString = strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
				}
			}
			if tokenString == "" {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized: Missing authentication"})
				return
			}

			claims := &authClaims{}
			token, err := jwt.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (any, error) {
				if token.Method != jwt.SigningMethodHS256 {
					return nil, jwt.ErrSignatureInvalid
				}
				return []byte(cfg.JWTSecret), nil
			}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
			if err != nil || !token.Valid || claims.Issuer != "dolomite" {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized: Invalid or expired token"})
				return
			}

			if strings.EqualFold(claims.Subject, cfg.AdminUsername) {
				if claims.Username != cfg.AdminUsername || claims.Subject != cfg.AdminUsername {
					writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized: Invalid or expired token"})
					return
				}
			} else {
				account, ok := findAccount(claims.Subject)
				if !ok || claims.Username != claims.Subject {
					writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized: Invalid or expired token"})
					return
				}
				if len(account.roles) == 0 {
					writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized: Invalid or expired token"})
					return
				}
			}
			next(w, r, ps)
		}
	}
}

// Observability adds a request ID, latency metrics, and structured access logs.
func Observability(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestID := strings.TrimSpace(r.Header.Get("X-Request-ID"))
		if requestID == "" {
			requestID = newRequestID()
		}
		w.Header().Set("X-Request-ID", requestID)
		r.Header.Set("X-Request-ID", requestID)
		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		started := time.Now()
		requestTotal.Add(1)
		activeRequests.Add(1)
		next.ServeHTTP(recorder, r)
		activeRequests.Add(-1)
		if recorder.status >= 400 {
			errorTotal.Add(1)
		}
		logger.Info("http_request",
			"request_id", requestID,
			"method", r.Method,
			"path", r.URL.Path,
			"status", recorder.status,
			"latency_ms", time.Since(started).Milliseconds(),
			"remote_addr", clientIP(r),
		)
	})
}

func writeError(w http.ResponseWriter, status int, code, message, requestID string) {
	writeJSON(w, status, map[string]string{
		"error":     message,
		"code":      code,
		"requestId": requestID,
	})
}

func requestID(r *http.Request) string {
	return r.Header.Get("X-Request-ID")
}

// SecurityHeaders adds baseline browser hardening headers.
func SecurityHeaders(environment string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(), payment=()")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https:; worker-src 'self' blob:")
		if strings.EqualFold(environment, "production") {
			w.Header().Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		next.ServeHTTP(w, r)
	})
}

// Observability contains middleware helpers for request tracing and structured logging.

func Signup(cfg config.Config) httprouter.Handle {
	return func(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
		var registration struct {
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := json.NewDecoder(r.Body).Decode(&registration); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request"})
			return
		}

		username := normalizeUsername(registration.Username)
		password := registration.Password
		if len(username) < 3 || len(username) > 64 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Username must be between 3 and 64 characters"})
			return
		}
		if strings.EqualFold(username, normalizeUsername(cfg.AdminUsername)) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "This username is already taken"})
			return
		}
		if len(password) < 6 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Password must be at least 6 characters"})
			return
		}

		account, created := createAccount(username, password)
		if !created {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "This username is already taken"})
			return
		}
		token, err := createTokenWithRoles(cfg, username, account.roles)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Could not create session"})
			return
		}
		setAuthCookie(w, cfg, token)
		writeJSON(w, http.StatusCreated, map[string]any{"handle": username, "roles": account.roles})
	}
}

// Register is an alias for clients that use a conventional registration route.
func Register(cfg config.Config) httprouter.Handle {
	return Signup(cfg)
}

func normalizeUsername(username string) string {
	return strings.ToLower(strings.TrimSpace(username))
}

func findAccount(username string) (accountRecord, bool) {
	accountMu.RLock()
	defer accountMu.RUnlock()
	account, ok := accounts[normalizeUsername(username)]
	return account, ok
}

func createAccount(username, password string) (accountRecord, bool) {
	accountUsername := normalizeUsername(username)
	accountMu.Lock()
	defer accountMu.Unlock()
	if _, exists := accounts[accountUsername]; exists {
		return accountRecord{}, false
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return accountRecord{}, false
	}
	account := accountRecord{passwordHash: hash, roles: []string{"user"}}
	accounts[accountUsername] = account
	return account, true
}

func verifyAccount(username, password string) (accountRecord, bool) {
	account, ok := findAccount(username)
	if !ok {
		return accountRecord{}, false
	}
	return account, bcrypt.CompareHashAndPassword(account.passwordHash, []byte(password)) == nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
