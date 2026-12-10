package httpx

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"nae/internal/config"

	"github.com/julienschmidt/httprouter"
)

func testConfig() config.Config {
	return config.Config{
		JWTSecret: "test-secret", AuthCookieName: "dolomite_auth", TokenTTL: time.Hour,
		Environment: "development", AdminUsername: "admin", AdminPassword: "password",
		AllowedOrigins: map[string]bool{"http://localhost:3000": true}, MaxRequestBytes: 1024,
	}
}

func TestCORSPreflight(t *testing.T) {
	tests := []struct {
		name, origin, environment string
		wantStatus                int
	}{
		{"allowed origin", "http://localhost:3000", "development", http.StatusOK},
		{"unknown development origin", "https://unknown.example", "development", http.StatusOK},
		{"unknown production origin", "https://unknown.example", "production", http.StatusForbidden},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodOptions, "/api/v1/media/process", nil)
			req.Header.Set("Origin", tt.origin)
			res := httptest.NewRecorder()
			CORS(map[string]bool{"http://localhost:3000": true}, tt.environment, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusNoContent)
			})).ServeHTTP(res, req)
			if res.Code != tt.wantStatus {
				t.Fatalf("got %d, want %d", res.Code, tt.wantStatus)
			}
			if tt.wantStatus == http.StatusOK && res.Header().Get("Access-Control-Allow-Methods") == "" {
				t.Fatal("expected allowed methods header")
			}
		})
	}
}

func TestLoginAndAuthTable(t *testing.T) {
	cfg := testConfig()
	loginTests := []struct {
		name, body string
		wantStatus int
	}{
		{"valid credentials", `{"username":"admin","password":"password"}`, http.StatusOK},
		{"invalid password", `{"username":"admin","password":"wrong"}`, http.StatusUnauthorized},
		{"malformed JSON", `{`, http.StatusBadRequest},
	}
	for _, tt := range loginTests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/login", strings.NewReader(tt.body))
			res := httptest.NewRecorder()
			Login(cfg)(res, req, nil)
			if res.Code != tt.wantStatus {
				t.Fatalf("got %d, want %d", res.Code, tt.wantStatus)
			}
			if tt.wantStatus == http.StatusOK {
				cookies := res.Result().Cookies()
				if len(cookies) == 0 || !cookies[0].HttpOnly {
					t.Fatal("expected HttpOnly session cookie")
				}
			}
		})
	}

	token, err := createToken(cfg, "admin")
	if err != nil {
		t.Fatal(err)
	}
	authTests := []struct {
		name, cookie, bearer string
		wantStatus           int
	}{
		{"missing credentials", "", "", http.StatusUnauthorized},
		{"invalid cookie", "bad-token", "", http.StatusUnauthorized},
		{"valid bearer", "", "Bearer " + token, http.StatusOK},
	}
	for _, tt := range authTests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/protected", nil)
			if tt.cookie != "" {
				req.AddCookie(&http.Cookie{Name: cfg.AuthCookieName, Value: tt.cookie})
			}
			if tt.bearer != "" {
				req.Header.Set("Authorization", tt.bearer)
			}
			res := httptest.NewRecorder()
			Auth(cfg)(func(w http.ResponseWriter, r *http.Request, p httprouter.Params) { w.WriteHeader(http.StatusOK) })(res, req, nil)
			if res.Code != tt.wantStatus {
				t.Fatalf("got %d, want %d", res.Code, tt.wantStatus)
			}
		})
	}
}

func TestSignupLoginAndAuth(t *testing.T) {
	cfg := testConfig()

	signupReq := httptest.NewRequest(http.MethodPost, "/api/v1/signup", strings.NewReader(`{"username":"alice","password":"secret1"}`))
	signupRes := httptest.NewRecorder()
	Signup(cfg)(signupRes, signupReq, nil)
	if signupRes.Code != http.StatusCreated {
		t.Fatalf("signup got %d, want %d", signupRes.Code, http.StatusCreated)
	}

	duplicateReq := httptest.NewRequest(http.MethodPost, "/api/v1/signup", strings.NewReader(`{"username":"alice","password":"secret2"}`))
	duplicateRes := httptest.NewRecorder()
	Signup(cfg)(duplicateRes, duplicateReq, nil)
	if duplicateRes.Code != http.StatusConflict {
		t.Fatalf("duplicate signup got %d, want %d", duplicateRes.Code, http.StatusConflict)
	}

	loginReq := httptest.NewRequest(http.MethodPost, "/api/v1/login", strings.NewReader(`{"username":"alice","password":"secret1"}`))
	loginRes := httptest.NewRecorder()
	Login(cfg)(loginRes, loginReq, nil)
	if loginRes.Code != http.StatusOK {
		t.Fatalf("login got %d, want %d", loginRes.Code, http.StatusOK)
	}

	cookies := loginRes.Result().Cookies()
	if len(cookies) == 0 {
		t.Fatal("expected login session cookie")
	}
	authReq := httptest.NewRequest(http.MethodGet, "/protected", nil)
	authReq.AddCookie(cookies[0])
	authRes := httptest.NewRecorder()
	Auth(cfg)(func(w http.ResponseWriter, r *http.Request, p httprouter.Params) { w.WriteHeader(http.StatusOK) })(authRes, authReq, nil)
	if authRes.Code != http.StatusOK {
		t.Fatalf("registered user auth got %d, want %d", authRes.Code, http.StatusOK)
	}
}

func TestRouteProtectionAndRequestLimit(t *testing.T) {
	cfg := testConfig()
	handler := NewRouter(cfg)
	tests := []struct {
		method, path string
		wantStatus   int
	}{
		{http.MethodGet, "/api/v1/health", http.StatusOK},
		{http.MethodPost, "/api/v1/video/export", http.StatusUnauthorized},
		{http.MethodGet, "/api/v1/video/status?jobId=missing", http.StatusUnauthorized},
	}
	for _, tt := range tests {
		t.Run(tt.path, func(t *testing.T) {
			req := httptest.NewRequest(tt.method, tt.path, nil)
			req.Header.Set("Origin", "http://localhost:3000")
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != tt.wantStatus {
				t.Fatalf("got %d, want %d", res.Code, tt.wantStatus)
			}
		})
	}

	req := httptest.NewRequest(http.MethodPost, "/api/v1/media/process", strings.NewReader(strings.Repeat("x", int(cfg.MaxRequestBytes)+1)))
	res := httptest.NewRecorder()
	LimitRequestBody(cfg.MaxRequestBytes, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })).ServeHTTP(res, req)
	if res.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("got %d, want 413", res.Code)
	}
}

func TestRateLimitTable(t *testing.T) {
	mu.Lock()
	visitors = make(map[string]*visitor)
	mu.Unlock()
	h := RateLimit(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	for i := 0; i < 31; i++ {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.RemoteAddr = "203.0.113.10:1234"
		res := httptest.NewRecorder()
		h.ServeHTTP(res, req)
		if i < 30 && res.Code != http.StatusNoContent {
			t.Fatalf("request %d got %d", i+1, res.Code)
		}
		if i == 30 {
			if res.Code != http.StatusTooManyRequests {
				t.Fatalf("got %d, want 429", res.Code)
			}
			if res.Header().Get("Retry-After") == "" {
				t.Fatal("expected Retry-After")
			}
		}
	}
}

func TestJSONErrorEnvelope(t *testing.T) {
	res := httptest.NewRecorder()
	writeJSON(res, http.StatusBadRequest, map[string]string{"error": "bad"})
	var body map[string]string
	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["error"] != "bad" {
		t.Fatalf("unexpected body: %v", body)
	}
}
