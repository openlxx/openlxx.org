;; Fixed Greek phrases the generator renders as one English segment
;; (gsb/literal/README.md). Matched on consecutive lemmas; SENSES names the
;; concordance sense of each word; TAG (optional) is the grammar of the whole,
;; else the last word's.

(phrase (lemmas "ἀντί" "ὅς") (senses because anth-phrase) (english "because") (tag "CONJ")
  (why "ἀνθ’ ὧν, \"in return for which [things]\", the Septuagint's \"because\" (Genesis 22:18; Leviticus 26:43; Deuteronomy 8:20): word for word \"in place of which\", which does not read. Fourth fix round, ursinia-vff.59 #15."))

(phrase (lemmas "ἐκ" "μέσος") (senses out-of midst) (english "out of [the] midst")
  (why "ἐκ μέσου, \"out of [the] midst\", as ἐν μέσῳ \"in [the] midst\"; the following genitive takes \"of\" (Genesis 19:29; Numbers 16:33; Deuteronomy 5:4). Word for word the rules gave \"out of between of\". Fourth fix round, ursinia-vff.57 #11."))

(phrase (lemmas "ἀνά" "μέσος") (senses meson between) (english "between") (tag "PREP")
  (why "ἀνὰ μέσον is the Septuagint's \"between\"; the concordance gives the English to μέσος (sense between) and leaves ἀνά unrendered."))

(phrase (lemmas "ἐν" "μέσος") (senses in midst) (english "in [the] midst")
  (why "ἐν μέσῳ, \"in [the] midst\"; the following genitive takes \"of\" (\"in [the] midst of the water\", Genesis 1:6)."))

(phrase (lemmas "ἵνα" "τίς") (senses why-phrase why) (english "why") (tag "ADV")
  (why "ἵνα τί, \"why\" (\"for what\")."))

(phrase (lemmas "ἀλλά" "ἤ") (senses rather alla-phrase) (english "rather") (tag "CONJ")
  (why "ἀλλ’ ἤ, \"but rather, except\" after a negative (Genesis 19:2 Οὐχί, ἀλλ’ ἢ ἐν τῇ πλατείᾳ καταλύσομεν; 28:17; 2 Corinthians 1:13): word for word \"rather or\", which does not read."))

(phrase (lemmas "εἰ" "μήν (I)") (senses oath surely) (english "surely") (tag "ADV")
  (why "εἰ μήν, the Septuagint's oath formula \"surely\" (Genesis 22:17, quoted in Hebrews 6:14; Numbers 14:28): word for word \"if surely\", which reads as a condition."))

(phrase (lemmas "κύριος" "ὁ" "θεός" "ὁ" "παντοκράτωρ") (senses lord the god the almighty) (english "the Lord God the Almighty")
  (why "Κύριος ὁ θεὸς ὁ παντοκράτωρ (Nahum 3:5, Zechariah 10:3, Amos): the articular title is in apposition and moves with the name; word for word it was left behind the verb (\"the Lord God says the Almighty\") or read as the verb's object. Nahum-Malachi batch, 2026-11-29."))

(phrase (lemmas "κύριος" "ὁ" "παντοκράτωρ") (senses lord the almighty) (english "[the] Lord the Almighty")
  (why "Κύριος ὁ παντοκράτωρ (Haggai 2:4, Malachi 3:7): as the longer phrase above, the apposition moves with the name (\"[the] Lord says the Almighty\" word for word). Nahum-Malachi batch, 2026-11-29."))

(phrase (lemmas "κύριος" "ὁ" "θεός" "σύ") (senses lord the god pronoun) (english "the Lord your God")
  (why "Κύριος ὁ θεός σου (ὑμῶν): the possessive goes before \"God\", inside the name phrase (Exodus 20:2)."))

(phrase (lemmas "κύριος" "ὁ" "θεός") (senses lord the god) (english "the Lord God")
  (why "Κύριος ὁ θεός (any case): the article before θεός carries the English \"the\", moved to the front (hand drafts, Genesis 2 chapter note)."))

(phrase (lemmas "κύριος" "Σαβαώθ") (senses lord name) (english "[the] Lord Sabaoth")
  (why "Κύριος σαβαώθ (any case), the prophets' title of God (Isaiah 1:9, quoted in Romans 9:29; 1 Kingdoms 1:3): one name phrase, so the indeclinable σαβαώθ moves with Κύριος when the subject moves. Word for word the rules left it behind (\"These [the] Lord says Sabaoth\", Isaiah 22:15) or read it as an object (\"[the] Lord will make Sabaoth\", 25:6). Isaiah/Jeremiah batch, 2026-11-29."))

(phrase (lemmas "ὁ" "κύριος" "παντοκράτωρ") (senses the lord almighty) (english "the Lord Almighty")
  (why "τῷ κυρίῳ Παντοκράτορι with the article (Zechariah 14:20, 21; Malachi 2): the article is the English \"the\"; the phrase without it supplied \"[the]\" as well, \"to the [the] Lord Almighty\" (a doubled-word error). Zechariah 12-14 batch, 2026-11-29."))

(phrase (lemmas "κύριος" "παντοκράτωρ") (senses lord almighty) (english "[the] Lord Almighty")
  (why "Κύριος παντοκράτωρ (any case), the title of God in the Twelve Prophets (Haggai 1:5, Zechariah 1:3, Malachi 1:4; 2 Kingdoms 7:8; quoted in 2 Corinthians 6:18): one name phrase. Swete prints Παντοκράτωρ with a capital, and after a genitive Κυρίου the capital opened speech word for word (\"from [the] Lord, Of Almighty\", Habakkuk 2:13; Job 5:17 had to be pinned). Nahum-Malachi batch, 2026-11-29."))
