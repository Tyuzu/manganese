package httpx

import (
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"nae/internal/config"

	"github.com/golang-jwt/jwt/v5"
	"github.com/julienschmidt/httprouter"
	"golang.org/x/crypto/bcrypt"
)

type visitor struct {
	lastSeen time.Time
	tokens   int
}

var (
	visitors = make(map[string]*visitor)
	mu       sync.Mutex
)

// RateLimit limits the number of requests per client IP.
func RateLimit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := r.RemoteAddr

		mu.Lock()
		v, exists := visitors[ip]
		if !exists {
			v = &visitor{lastSeen: time.Now(), tokens: 10}
			visitors[ip] = v
		}
		v.lastSeen = time.Now()

		if v.tokens <= 0 {
			mu.Unlock()
			http.Error(w, `{"error":"Too many requests"}`, http.StatusTooManyRequests)
			return
		}
		v.tokens--
		mu.Unlock()

		next.ServeHTTP(w, r)
	})
}

// CORS adds the CORS headers required by the frontend.
func CORS(allowedOrigins map[string]bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && allowedOrigins[origin] {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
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
	now := time.Now()
	claims := authClaims{Username: username, Roles: []string{"admin", "user"}, RegisteredClaims: jwt.RegisteredClaims{
		Subject:   username,
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(cfg.TokenTTL)),
	}}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(cfg.JWTSecret))
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

// Login verifies configured credentials and establishes an HttpOnly session cookie.
func Login(cfg config.Config) httprouter.Handle {
	return func(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
		var credentials struct {
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := json.NewDecoder(r.Body).Decode(&credentials); err != nil {
			writeJSON(w, 400, map[string]string{"error": "Invalid request"})
			return
		}

		usernameOK := subtle.ConstantTimeCompare([]byte(credentials.Username), []byte(cfg.AdminUsername)) == 1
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

		token, err := createToken(cfg, cfg.AdminUsername)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "Could not create session"})
			return
		}
		cookie := &http.Cookie{Name: cfg.AuthCookieName, Value: token, Path: "/", HttpOnly: true, Secure: cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: int(cfg.TokenTTL.Seconds()), Expires: time.Now().Add(cfg.TokenTTL)}
		if cfg.CookieDomain != "" {
			cookie.Domain = cfg.CookieDomain
		}
		http.SetCookie(w, cookie)
		writeJSON(w, 200, map[string]any{"handle": cfg.AdminUsername, "roles": []string{"admin", "user"}})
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
			if err != nil || !token.Valid {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized: Invalid or expired token"})
				return
			}
			next(w, r, ps)
		}
	}
}
