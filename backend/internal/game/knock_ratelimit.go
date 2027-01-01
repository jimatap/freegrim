package game

import (
	"sync"
	"time"
)

const (
	knockRoomLimit  = 5
	knockRoomWindow = 5 * time.Minute

	knockIPLimit  = 15
	knockIPWindow = 10 * time.Minute
)

// knockRateLimiter tracks failed Secret Knock attempts in sliding windows per (IP, roomCode)
// and globally per IP to prevent brute-forcing room passphrases within a game.
type knockRateLimiter struct {
	mu           sync.Mutex
	roomLimit    int
	roomWindow   time.Duration
	ipLimit      int
	ipWindow     time.Duration
	roomFailures map[string][]time.Time
	ipFailures   map[string][]time.Time
}

func newKnockRateLimiter() *knockRateLimiter {
	return &knockRateLimiter{
		roomLimit:    knockRoomLimit,
		roomWindow:   knockRoomWindow,
		ipLimit:      knockIPLimit,
		ipWindow:     knockIPWindow,
		roomFailures: make(map[string][]time.Time),
		ipFailures:   make(map[string][]time.Time),
	}
}

func filterWindow(entries []time.Time, cutoff time.Time) []time.Time {
	kept := entries[:0]
	for _, ts := range entries {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	return kept
}

func (l *knockRateLimiter) Check(ip, roomCode string, now time.Time) (bool, time.Duration) {
	if l == nil {
		return true, 0
	}
	if ip == "" {
		ip = "unknown"
	}
	roomKey := ip + "|" + roomCode

	l.mu.Lock()
	defer l.mu.Unlock()

	if prev, ok := l.roomFailures[roomKey]; ok {
		kept := filterWindow(prev, now.Add(-l.roomWindow))
		if len(kept) == 0 {
			delete(l.roomFailures, roomKey)
		} else {
			l.roomFailures[roomKey] = kept
			if len(kept) >= l.roomLimit {
				retry := kept[0].Add(l.roomWindow).Sub(now)
				if retry < time.Second {
					retry = time.Second
				}
				return false, retry
			}
		}
	}

	if prev, ok := l.ipFailures[ip]; ok {
		kept := filterWindow(prev, now.Add(-l.ipWindow))
		if len(kept) == 0 {
			delete(l.ipFailures, ip)
		} else {
			l.ipFailures[ip] = kept
			if len(kept) >= l.ipLimit {
				retry := kept[0].Add(l.ipWindow).Sub(now)
				if retry < time.Second {
					retry = time.Second
				}
				return false, retry
			}
		}
	}

	return true, 0
}

func (l *knockRateLimiter) RecordFailure(ip, roomCode string, now time.Time) {
	if l == nil {
		return
	}
	if ip == "" {
		ip = "unknown"
	}
	roomKey := ip + "|" + roomCode

	l.mu.Lock()
	defer l.mu.Unlock()

	roomKept := filterWindow(l.roomFailures[roomKey], now.Add(-l.roomWindow))
	l.roomFailures[roomKey] = append(roomKept, now)

	ipKept := filterWindow(l.ipFailures[ip], now.Add(-l.ipWindow))
	l.ipFailures[ip] = append(ipKept, now)

	// Opportunistic prune when maps grow large to keep memory bounded.
	if len(l.roomFailures) > 1024 {
		cutoff := now.Add(-l.roomWindow)
		for k, v := range l.roomFailures {
			kept := filterWindow(v, cutoff)
			if len(kept) == 0 {
				delete(l.roomFailures, k)
			} else {
				l.roomFailures[k] = kept
			}
		}
	}
	if len(l.ipFailures) > 1024 {
		cutoff := now.Add(-l.ipWindow)
		for k, v := range l.ipFailures {
			kept := filterWindow(v, cutoff)
			if len(kept) == 0 {
				delete(l.ipFailures, k)
			} else {
				l.ipFailures[k] = kept
			}
		}
	}
}
