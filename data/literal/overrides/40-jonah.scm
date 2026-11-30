;; Per-word overrides and pinned verses for Jonah (gsb/literal/README.md).
;; (word "ref#n" item ...): (lemma "x") (tag "X") (sense name) (english "text")
;;   (before "[supplied]") (after "[supplied]") (subject "it") (why "...")
;; (verse "ref" (why "...") (literal seg ...)): the whole verse as written.
;; Rule 16a: supplied articles and linking verbs only where the verse is
;; unreadable without them; no pronoun chosen from a referent.

;; Jonah 1
(word "jonah.1.2#14" (sense because) (why "ὅτι gives the reason."))
(word "jonah.1.7#13" (english "whom") (why "τίνος ἕνεκεν: on account of whom; \"of who\" is not English."))
(verse "jonah.1.8" (why "εἶπον is the sailors' third plural (person-unsure, not \"I\"); τίς σου ἡ ἐργασία, \"what [is] your work\"; ἐκ ποίας χώρας: the genitive after ἐκ took a second \"of\" after \"what sort of\" (\"what sort of of country\"; rule fault: the helper of a genitive after an interrogative adjective that ends in \"of\").") (literal ("And" 1) ("they said" 2) ("to" (3 to)) ("him," 4) ("Report" 5) ("to us" 6) ("what" 7) ("your" 8) ("labor" (9 absorbed) (10 labor "ἐργασία")) ("is," 11) ("and" 12) ("from where" 13) ("do you come," 14) ("and" 15) ("out of" 16) ("what sort of" 17) ("country" 18) ("and" 19) ("out of" 20) ("what sort of" 21) ("people" 22) ("are" 23) ("you?" 24)))
(word "jonah.1.9#17" (english "who") (why "ὃς ἐποίησεν τὴν θάλασσαν: the antecedent is the Lord God, a person; not \"which\"."))
(word "jonah.1.10#10" (english "him/it") (why "εἶπαν πρὸς αὐτόν: Jonah; the rules took φόβον (\"it\"); the open form."))
(word "jonah.1.10#13" (sense do) (why "Τί τοῦτο ἐποίησας: what [is] this you did."))
(word "jonah.1.10#24" (sense because) (why "ὅτι gives the reason."))
(word "jonah.1.11#7" (sense do) (why "Τί σοι ποιήσομεν: what shall we do to you."))
(word "jonah.1.11#14" (sense because) (why "ὅτι gives the reason."))
(word "jonah.1.13#13" (sense because) (why "ὅτι gives the reason."))
(word "jonah.1.14#30" (sense do) (why "ὃν τρόπον ἐβούλου πεποίηκας: as you wished you have done."))

;; Jonah 2
(verse "jonah.2.1" (why "πρὸς Κύριον τὸν θεὸν αὐτοῦ: \"to [the] Lord his God\"; the rules gave \"to his the Lord God\" (rule fault: Κύριος ὁ θεός + αὐτοῦ, as Psalms and 2 Chronicles pins).") (literal ("And" 1) ("Jonah" 3) ("prayed" 2) ("to" (4 to)) ("[the] Lord" 5) ("his" 8) ("God" (6 absorbed) 7) ("out of" 9) ("the belly" 10 11) ("of the sea monster," 12 13)))
(word "jonah.2.9#11" (sense vow) (why "ὅσα ηὐξάμην ἀποδώσω σοι: what I vowed I will pay, as εὔξαντο εὐχάς (1:16)."))
(word "jonah.2.10#2" (subject "it") (why "προσετάγη τῷ κήτει: it was commanded to the sea monster, an impersonal passive with the dative."))

;; Jonah 3
(word "jonah.3.2#17" (sense formerly) (why "κατὰ τὸ κήρυγμα τὸ ἔμπροσθεν: the former preaching, the adverb used as an adjective."))
(word "jonah.3.4#11" (tag "N-GSF") (why "πορείαν ἡμέρας μιᾶς: a journey of one day, the genitive singular."))
(word "jonah.3.5#13" (sense sackcloth) (why "ἐνεδύσαντο σάκκους: they put on sackcloth, as Joel 1:8."))
(word "jonah.3.6#25" (sense sackcloth) (why "περιεβάλετο σάκκον: sackcloth."))
(verse "jonah.3.7" (why "Οἱ ἄνθρωποι καὶ τὰ κτήνη καὶ οἱ βόες καὶ τὰ πρόβατα μὴ γευσάσθωσαν: the four members are one subject of the prohibition; the rules put \"let not\" before the last only, and read ὕδωρ as the subject of πιέτωσαν (\"let water drink\"), a false actor (rule fault: subject members joined by καί before a negated third person imperative).") (literal ("And" 1) ("he/she/it was proclaimed" 2) ("and" 3) ("was said" (4 say "λέγω")) ("in" 5) ("Nineveh" (6 unrendered) (7 name "Νινευή")) ("from" (8 from)) ("the king" 9 10) ("and" 11) ("from" (12 from)) ("his" 15) ("nobles" (13 absorbed) (14 noble "μεγιστάν")) ("saying," 16) ("Let not" 28 (29 taste "γεύομαι")) ("the humans" 17 18) ("and" 19) ("the livestock" 20 21) ("and" 22) ("the oxen" 23 (24 ox "βοῦς")) ("and" 25) ("the sheep" 26 27) ("taste" (cont 29)) ("anything" (30 anything)) ("nor" 31) ("let them graze" (32 graze "νέμω")) ("nor" 33) ("let them drink" (35 drink "πίνω")) ("water." 34)))
(verse "jonah.3.8" (why "καὶ περιεβάλοντο σάκκους οἱ ἄνθρωποι καὶ τὰ κτήνη: the humans and the livestock are one subject; the rules moved only the first member and left \"and the livestock\" after the object, where it reads as a second object (rule fault: a subject of members joined by καί after the verb's object). σάκκους is sackcloth.") (literal ("And" 1) ("the humans" 4 5) ("and" 6) ("the livestock" 7 8) ("threw around" (2 throw-around "περιβάλλω")) ("sackcloths," (3 sackcloth)) ("and" 9) ("cried aloud" (10 cry-aloud "ἀναβοάω")) ("to" (11 to)) ("God" (12 unrendered) 13) ("intently;" 14) ("and" 15) ("they turned back" (16 turn-back "ἀποστρέφω")) ("each" 17) ("from" 18) ("his" 21) ("evil" (19 absorbed) (22 attributive) 23) ("way" 20) ("and" 24) ("from" 25) ("the unrighteousness" 26 27) ("in" (28 attributive) 29) ("their" 31) ("hands," 30) ("saying" 32)))
(word "jonah.3.10#26" (sense do) (why "τοῦ ποιῆσαι αὐτοῖς: to do to them."))
(word "jonah.3.10#30" (sense do) (why "καὶ οὐκ ἐποίησεν: and he did not do [it]."))

;; Jonah 4
(word "jonah.4.2#11" (lemma "ὁ") (tag "T-NPM") (why "οἷ λόγοι μου: Swete prints οἷ, a misprint for the article οἱ (ursinia-vff.50); not the relative \"which\"."))
(word "jonah.4.2#31" (after "[are]") (why "ὅτι σὺ ἐλεήμων καὶ οἰκτίρμων: a verbless clause."))
(word "jonah.4.3#11" (sense because) (why "ὅτι gives the reason."))
(word "jonah.4.3#12" (after "[is]") (why "ὅτι καλὸν τὸ ἀποθανεῖν με: a verbless clause."))
(word "jonah.4.3#16" (sense than) (why "καλὸν τὸ ἀποθανεῖν με ἢ ζῆν με: better to die than to live."))
(word "jonah.4.7#6" (english "daybreak") (why "σκώληκι ἑωθινῇ: the attributive adjective, a daybreak worm; not \"to daybreak\"."))
(word "jonah.4.8#14" (english "scorching") (why "πνεύματι καύσωνος συνκαίοντι: the attributive participle, a scorching wind; not \"to scorching\"."))
(word "jonah.4.8#36" (sense than) (why "Καλόν μοι ἀποθανεῖν με ἢ ζῆν: better to die than to live, as 4:3."))
(word "jonah.4.11#13" (subject "") (why "Its subject is πλείους δώδεκα μυριάδες after it."))
