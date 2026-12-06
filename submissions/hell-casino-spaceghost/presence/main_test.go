package main

import "testing"

func TestAnnexAddresses(t *testing.T) {
	g := &gateway{rooms: make(map[string]*room), limit: seats * 3}
	var first *room
	var opening *guest
	for i := 0; i < seats; i++ {
		r, p := g.reserve("salon-13", 0, nil)
		if p == nil || r.deck != 1 {
			t.Fatal("first annex", i)
		}
		first, opening = r, p
	}
	second, passenger := g.reserve("salon-13", 0, nil)
	if passenger == nil || second.deck != 2 {
		t.Fatal("room did not grow")
	}
	r, p := g.reserve("salon-13", 1, nil)
	if r != first || p != nil {
		t.Fatal("exact full address silently moved")
	}
	r, p = g.reserve("salon-13", 2, nil)
	if r != second || p == nil {
		t.Fatal("a friend could not join the second annex")
	}
	g.remove("salon-13", first, opening)
	r, p = g.reserve("salon-13", 1, nil)
	if r != first || p == nil {
		t.Fatal("released seat was not reusable")
	}
}
