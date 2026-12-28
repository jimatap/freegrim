package auth

import (
	"testing"
	"time"
)

func TestParseStatsRange(t *testing.T) {
	// 2026-12-26 05:30:00 UTC == 2026-12-25 21:30:00 PST (UTC-8, js tzOffset = +480)
	now := time.Date(2026, 12, 26, 5, 30, 0, 0, time.UTC)

	key, since := parseStatsRange("today", 480, now)
	if key != "today" || since == nil {
		t.Fatalf("expected today with non-nil since, got %q %v", key, since)
	}
	// Midnight PST on Dec 25 is 2026-12-25 08:00:00 UTC.
	wantToday := time.Date(2026, 12, 25, 8, 0, 0, 0, time.UTC)
	if !since.Equal(wantToday) {
		t.Fatalf("today since = %v, want %v", since, wantToday)
	}

	key, since = parseStatsRange("7d", 0, now)
	if key != "7d" || since == nil || !since.Equal(now.Add(-7*24*time.Hour)) {
		t.Fatalf("unexpected 7d result: %q %v", key, since)
	}

	key, since = parseStatsRange("30d", 0, now)
	if key != "30d" || since == nil || !since.Equal(now.Add(-30*24*time.Hour)) {
		t.Fatalf("unexpected 30d result: %q %v", key, since)
	}

	key, since = parseStatsRange("all", 0, now)
	if key != "all" || since != nil {
		t.Fatalf("expected all with nil since, got %q %v", key, since)
	}

	key, since = parseStatsRange("bogus", 0, now)
	if key != "all" || since != nil {
		t.Fatalf("expected unknown range to fall back to all, got %q %v", key, since)
	}
}

func TestAggregatePersonalStats(t *testing.T) {
	rows := []rawStatRow{
		{RoleID: "washerwoman", RoleName: "Washerwoman", Team: "citizen", Alignment: "good", Won: true},
		{RoleID: "washerwoman", RoleName: "Washerwoman", Team: "citizen", Alignment: "good", Won: false},
		{RoleID: "washerwoman", RoleName: "Washerwoman", Team: "citizen", Alignment: "good", Won: true},
		{RoleID: "imp", RoleName: "Imp", Team: "fiend", Alignment: "evil", Won: true},
		{RoleID: "poisoner", RoleName: "Poisoner", Team: "accomplice", Alignment: "evil", Won: false},
	}

	got := aggregatePersonalStats(rows)
	if !got.Unlocked {
		t.Fatalf("expected unlocked=true")
	}
	if got.Overall.Games != 5 || got.Overall.Wins != 3 || got.Overall.Losses != 2 || got.Overall.WinRate != 60 {
		t.Fatalf("unexpected overall stats: %+v", got.Overall)
	}
	if got.Alignment.Good.Games != 3 || got.Alignment.Good.Wins != 2 || got.Alignment.Good.Losses != 1 || got.Alignment.Good.WinRate != 67 {
		t.Fatalf("unexpected good stats: %+v", got.Alignment.Good)
	}
	if got.Alignment.Evil.Games != 2 || got.Alignment.Evil.Wins != 1 || got.Alignment.Evil.Losses != 1 || got.Alignment.Evil.WinRate != 50 {
		t.Fatalf("unexpected evil stats: %+v", got.Alignment.Evil)
	}
	if len(got.Roles) != 3 {
		t.Fatalf("expected 3 role buckets, got %d", len(got.Roles))
	}
	// Sorted by games DESC, then wins DESC: Washerwoman (3), Imp (1, 1W), Poisoner (1, 0W)
	if got.Roles[0].RoleID != "washerwoman" || got.Roles[0].Wins != 2 || got.Roles[0].Losses != 1 || got.Roles[0].WinRate != 67 {
		t.Fatalf("unexpected first role: %+v", got.Roles[0])
	}
	if got.Roles[1].RoleID != "imp" || got.Roles[1].WinRate != 100 {
		t.Fatalf("unexpected second role: %+v", got.Roles[1])
	}
	if got.Roles[2].RoleID != "poisoner" || got.Roles[2].WinRate != 0 {
		t.Fatalf("unexpected third role: %+v", got.Roles[2])
	}
}
