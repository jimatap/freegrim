package game

import (
	"testing"
	"time"
)

func TestKnockRateLimiterPerRoomAndWindow(t *testing.T) {
	rl := newKnockRateLimiter()
	now := time.Now()

	for i := 0; i < knockRoomLimit; i++ {
		if ok, _ := rl.Check("1.2.3.4", "ROOMAA", now); !ok {
			t.Fatalf("attempt %d should be allowed before hitting room limit", i+1)
		}
		rl.RecordFailure("1.2.3.4", "ROOMAA", now)
	}

	// Next attempt for same IP + same room is blocked with a positive Retry-After.
	if ok, retry := rl.Check("1.2.3.4", "ROOMAA", now.Add(time.Second)); ok {
		t.Fatalf("expected IP+room to be rate limited after %d failures", knockRoomLimit)
	} else if retry <= 0 {
		t.Fatalf("expected positive retryAfter, got %v", retry)
	}

	// Different room for same IP is still allowed until global IP limit is hit.
	if ok, _ := rl.Check("1.2.3.4", "ROOMBB", now.Add(time.Second)); !ok {
		t.Fatalf("different room should not be blocked by per-room limit")
	}

	// After room window expires, ROOMAA is allowed again.
	if ok, _ := rl.Check("1.2.3.4", "ROOMAA", now.Add(knockRoomWindow+time.Second)); !ok {
		t.Fatalf("expected room limit to expire after window")
	}
}

func TestKnockRateLimiterGlobalIPLimit(t *testing.T) {
	rl := newKnockRateLimiter()
	now := time.Now()

	rooms := []string{"ROOM01", "ROOM02", "ROOM03", "ROOM04"}
	for i := 0; i < knockIPLimit; i++ {
		roomCode := rooms[i%len(rooms)]
		if ok, _ := rl.Check("9.8.7.6", roomCode, now); !ok {
			t.Fatalf("attempt %d across rooms should be allowed before global IP limit", i+1)
		}
		rl.RecordFailure("9.8.7.6", roomCode, now)
	}

	// Even a brand-new room is now blocked for this IP.
	if ok, retry := rl.Check("9.8.7.6", "ROOM99", now.Add(time.Second)); ok {
		t.Fatalf("expected global IP limit to block after %d failures", knockIPLimit)
	} else if retry <= 0 {
		t.Fatalf("expected positive retryAfter, got %v", retry)
	}

	// Another IP is completely unaffected.
	if ok, _ := rl.Check("5.5.5.5", "ROOM99", now.Add(time.Second)); !ok {
		t.Fatalf("unrelated IP should not be rate limited")
	}

	// After global IP window expires, original IP is allowed again.
	if ok, _ := rl.Check("9.8.7.6", "ROOM99", now.Add(knockIPWindow+time.Second)); !ok {
		t.Fatalf("expected global IP limit to expire after window")
	}
}
