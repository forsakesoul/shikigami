package link

import "testing"

func TestReadProblems(t *testing.T) {
	x, err := readProblems([]byte(`{"mode":"ask","drafts":[{"id":"aaaa0001","title":"t","body":"b","at":1767693600000,"times":2,"same":5,"private":true},{"id":"aaaa0002","title":"u","body":"c","at":1767693600000,"times":1,"url":"https://example.com/1"},{"id":"aaaa0003","title":"v","body":"d","at":1,"times":1,"opened":true}],"open":["https://example.com/new"],"failed":1}`))
	if err != nil || x.Mode != "ask" || len(x.Drafts) != 3 || len(x.Open) != 1 || x.Failed != 1 {
		t.Fatalf("%+v %v", x, err)
	}
	if w := x.Waiting(); len(w) != 1 || w[0].ID != "aaaa0001" || w[0].Same != 5 || !w[0].Private || w[0].Times != 2 || w[0].At.IsZero() {
		t.Errorf("%+v", w)
	}
	if _, err := readProblems([]byte("Usage")); err == nil {
		t.Error("takes a usage text for an answer")
	}
}
