package config

import "testing"

func TestValidateOrInitJWTSecret(t *testing.T) {
	// Production rejects empty, placeholder, or short secrets.
	for _, bad := range []string{
		"",
		"dev-insecure-grimcircle-secret-change-in-prod",
		"change-me-in-production-to-a-long-random-secret",
		"too-short-secret",
	} {
		cfg := Config{
			FrontendURL: "https://grimcircle.app",
			JWTSecret:   bad,
		}
		if _, err := cfg.ValidateOrInitJWTSecret(); err == nil {
			t.Fatalf("expected production ValidateOrInitJWTSecret to reject %q", bad)
		}
	}

	// Production accepts a strong 32+ char secret.
	prodCfg := Config{
		FrontendURL: "https://grimcircle.app",
		JWTSecret:   "0123456789abcdef0123456789abcdef",
	}
	ephemeral, err := prodCfg.ValidateOrInitJWTSecret()
	if err != nil || ephemeral {
		t.Fatalf("expected valid production secret, got ephemeral=%v err=%v", ephemeral, err)
	}

	// Dev mode generates a random ephemeral secret when unset.
	devCfg := Config{
		FrontendURL: "http://localhost:5173",
		JWTSecret:   "",
	}
	ephemeral, err = devCfg.ValidateOrInitJWTSecret()
	if err != nil || !ephemeral || len(devCfg.JWTSecret) < 64 {
		t.Fatalf("expected ephemeral dev secret, got ephemeral=%v len=%d err=%v", ephemeral, len(devCfg.JWTSecret), err)
	}
}
