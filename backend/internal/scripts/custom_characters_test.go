package scripts

import (
	"context"
	"testing"
)

func TestCustomCharactersSaveOverwriteAndDelete(t *testing.T) {
	svc := NewService(nil)
	ctx := context.Background()
	userID := "user-123"

	saved1, err := svc.SaveCustomCharacterForUser(ctx, userID, Role{
		Name:    "Watchmaker",
		Team:    "citizen",
		Ability: "Each night, choose a player: you learn their night order.",
		IconKey: "hourglass",
	}, false)
	if err != nil {
		t.Fatalf("expected save to succeed, got %v", err)
	}
	if saved1.ID == "" {
		t.Fatalf("expected generated ID")
	}

	// Overwrite existing entry keeps the same ID
	updated, err := svc.SaveCustomCharacterForUser(ctx, userID, Role{
		ID:      saved1.ID,
		Name:    "Watchmaker",
		Team:    "citizen",
		Ability: "Updated ability text.",
		IconKey: "hourglass",
	}, true)
	if err != nil {
		t.Fatalf("expected overwrite to succeed, got %v", err)
	}
	if updated.ID != saved1.ID {
		t.Fatalf("expected overwrite to keep ID %q, got %q", saved1.ID, updated.ID)
	}

	// Save as new generates a fresh ID
	copyChar, err := svc.SaveCustomCharacterForUser(ctx, userID, Role{
		ID:      saved1.ID,
		Name:    "Watchmaker",
		Team:    "citizen",
		Ability: "Alternate variant.",
		IconKey: "hourglass",
	}, false)
	if err != nil {
		t.Fatalf("expected save-as-new to succeed, got %v", err)
	}
	if copyChar.ID == saved1.ID {
		t.Fatalf("expected save-as-new to generate a distinct ID")
	}

	list, err := svc.ListCustomCharactersForUser(ctx, userID)
	if err != nil {
		t.Fatalf("expected list to succeed, got %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("expected 2 custom characters, got %d", len(list))
	}

	if err := svc.DeleteCustomCharacterForUser(ctx, userID, saved1.ID); err != nil {
		t.Fatalf("expected delete to succeed, got %v", err)
	}
	listAfter, err := svc.ListCustomCharactersForUser(ctx, userID)
	if err != nil {
		t.Fatalf("expected list after delete to succeed, got %v", err)
	}
	if len(listAfter) != 1 || listAfter[0].ID != copyChar.ID {
		t.Fatalf("expected only %q to remain, got %+v", copyChar.ID, listAfter)
	}
}
