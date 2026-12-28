package content

import (
	"strings"
	"testing"
	"time"
)

func TestRenderKeepsParagraphsAndLineBreaks(t *testing.T) {
	got := Render("පළමු පේළිය\nදෙවන පේළිය\n\n**තද** අකුරු\n\n***\n\nஅடுத்த பத்தி")
	for _, want := range []string{"<p>පළමු පේළිය<br", "<strong>තද</strong>", "<hr", "<p>அடுத்த பத்தி</p>"} {
		if !strings.Contains(got, want) {
			t.Errorf("rendered HTML missing %q in %q", want, got)
		}
	}
}

func TestRenderLeavesProseAlone(t *testing.T) {
	for source, want := range map[string]string{
		"එක.\n\n    ගෙදර ගියා.\n\n\tනිදාගත්තා.": "<p>එක.</p>\n<p>ගෙදර ගියා.</p>\n<p>නිදාගත්තා.</p>\n",
		"- කොහෙද යන්නේ?\n- ගෙදර.":               "<p>- කොහෙද යන්නේ?<br>\n- ගෙදර.</p>\n",
		"1. එක\n\nදෙක":                     "<p>1. එක</p>\n<p>දෙක</p>\n",
		"ගියා.\n---\nආවා.":                 "<p>ගියා.</p>\n<hr>\n<p>ආවා.</p>\n",
		"ගියා.\n\n          * * *\n\nආවා.": "<p>ගියා.</p>\n<hr>\n<p>ආවා.</p>\n",
		"[අම්මා]: එන්න":                    "<p>[අම්මා]: එන්න</p>\n",
		"[Amma](softly) come":              "<p>[Amma](softly) come</p>\n",
		"see https://aetha.lk/x now":       "<p>see <a href=\"https://aetha.lk/x\" rel=\"nofollow noopener\" target=\"_blank\">https://aetha.lk/x</a> now</p>\n",
	} {
		if got := Render(source); got != want {
			t.Errorf("Render(%q)\n got %q\nwant %q", source, got, want)
		}
	}
}

// Without the limit on marks this takes most of a minute.
func TestRenderIsNotSlowedDownByMarks(t *testing.T) {
	start := time.Now()
	got := Render(strings.Repeat("* _", 60_000) + "\n\nand *then*")
	if took := time.Since(start); took > 5*time.Second {
		t.Errorf("rendering took %s", took)
	}
	if !strings.HasPrefix(got, "<p>* _* _") || !strings.Contains(got, "<p>and <em>then</em></p>") {
		t.Errorf("rendered %q ... %q", got[:40], got[len(got)-40:])
	}
	if got := Render(strings.Repeat("*එක* දෙක ", 900)); strings.Count(got, "<em>") != 900 {
		t.Error("a long paragraph lost its emphasis")
	}
}

func TestRenderRemovesActiveContent(t *testing.T) {
	inputs := []string{
		"<script>alert(1)</script>hello",
		"<img src=x onerror=alert(1)>",
		"[x](javascript:alert(1))",
		"[x](java&#115;cript:alert(1))",
		"[x](data:text/html;base64,PHNjcmlwdD4=)",
		"<svg><a xlink:href=\"javascript:alert(1)\">x</a></svg>",
	}
	for _, in := range inputs {
		got := strings.ToLower(Render(in))
		for _, bad := range []string{"<script", "<img", "<svg", "onerror", "href=\"javascript", "href=\"data"} {
			if strings.Contains(got, bad) {
				t.Errorf("Render(%q) = %q, contains %q", in, got, bad)
			}
		}
	}
}

func TestWordCount(t *testing.T) {
	if got := WordCount("ගමේ පාසල # *** two words"); got != 4 {
		t.Fatalf("WordCount = %d, want 4", got)
	}
}
