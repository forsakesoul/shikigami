package link

import "testing"

func TestLibraryResponses(t *testing.T) {
	list, err := readLibrary("list", []byte(`{"matters":[{"id":"m"}],"total":1}`))
	if err != nil || len(list.Things.Matters) != 1 || list.Things.Matters[0].ID != "m" {
		t.Fatal(list, err)
	}
	detail, err := readLibrary("detail", []byte(`{"from":"2027-01-01T00:00:00Z","people":[{"id":"p"}],"steps":[{"text":"ready"}]}`))
	if err != nil || detail.Thing.From.Year() != 2027 || len(detail.Thing.People) != 1 || len(detail.Thing.Steps) != 1 {
		t.Fatal(detail, err)
	}
	graph, err := readLibrary("map", []byte(`{"centre":{"kind":"home"},"near":[{"kind":"matter","ref":"m"}]}`))
	if err != nil || graph.Centre == nil || graph.Centre.Kind != "home" || len(graph.Near) != 1 {
		t.Fatal(graph, err)
	}
	search, err := readLibrary("look", []byte(`{"hits":[{"kind":"person","ref":"p"}]}`))
	if err != nil || len(search.Hits.Hits) != 1 {
		t.Fatal(search, err)
	}
	answer, err := readLibrary("answer", []byte(`{"text":"ready","from":[{"kind":"matter","ref":"m"}]}`))
	if err != nil || len(answer.Said.From) != 1 || answer.Said.From[0].Ref != "m" {
		t.Fatal(answer, err)
	}
	if _, err := readLibrary("edit", []byte("{}")); err == nil {
		t.Fatal("unknown operation accepted")
	}
}
