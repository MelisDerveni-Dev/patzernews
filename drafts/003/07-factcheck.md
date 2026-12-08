# Fact-check: issue 3 (drafts/003/04-draft.json), re-run after the writer's fixes

Sources opened for this check: pool `data/pool/2026-12-08.json`; https://lichess.org/api/broadcast/qfkdt8mn.pgn (game 11, moves 1-68 and clocks); https://lichess.org/api/broadcast/round/vmkHxJXK.pgn; ChessBase game-11 report; FIDE game-11 report; FIDE format page; ferz.co schedule; FIDE Lazavik report; chess-results final standings and Lazavik player card; chess.com SCC Lazavik-Andreikin and Firouzja-Artemiev articles; chess.com December rating list; ChessBase 2025 President Cup r9; ChessBase 5th President Cup preview; presidentcup.uz; chess.com London Classic article.

## Header / intro

| # | Claim | Verdict | Source |
|---|---|---|---|
| 1 | Gukesh has three games left, starting today (Dec 8) | OK | [pool]; https://www.ferz.co/blog/world-chess-championship-2026 |
| 2 | Sindarov leads 6-5 | OK | [pool] |
| 3 | Lazavik and Svane won titles; Karthikeyan leads in Almaty | OK | [pool]; https://www.fide.com/denis-lazavik-wins-european-rapid-championship-2026/ |

## Story 1: Gukesh vs Sindarov

| # | Claim | Verdict | Source |
|---|---|---|---|
| 4 | Standings Sindarov 6, Gukesh 5 | OK (matches pool exactly) | [pool] |
| 5 | Three classical games left, in Geneva | OK | [pool]; FIDE format page |
| 6 | Gukesh won game 11 on Dec 7, with Black, in 68 moves | OK | https://en.chessbase.com/post/world-championship-2026-11 ; FIDE game-11 report; PGN (68...Kf4 0-1). The date in the PGN header (2026.11.11) is wrong; both reports give Dec 7 |
| 7 | First win of the match and first classical win over Sindarov | OK | https://en.chessbase.com/post/world-championship-2026-11 |
| 8 | Quote "Three more tries!" | OK | https://en.chessbase.com/post/world-championship-2026-11 |
| 9 | Eight of the 11 games drawn | OK | [pool] (3 decisive games); PGN round results |
| 10 | Gukesh needs 2.5 to win outright; exactly 2 makes 7-7 and sends it to tiebreaks | OK | [pool] + https://www.fide.com/salesforce-fide-world-championship-match-2026-schedule-format-and-prize-fund-confirmed/ |
| 11 | Headline: three draws make Sindarov champion (6 + 1.5 = 7.5) | OK | [pool] + FIDE format page |
| 12 | Rapid tiebreaks on Dec 12 | OK | FIDE format page |
| 13 | Game 12 Dec 8; games 13 and 14 Dec 10 and 11 | OK | https://www.ferz.co/blog/world-chess-championship-2026 |
| 14 | Gukesh has not won with White; his only decisive White game was game 6, a loss | OK | PGN round results (G2, G4, G8, G10 drawn; G6 0-1); [pool] |
| 15 | His one win came with Black | OK | [pool] |
| 16 | Games 12 and 14 are his last two Whites | OK | PGN; ferz.co |

## Story 2: Lazavik

| # | Claim | Verdict | Source |
|---|---|---|---|
| 17 | Lazavik is 20, from Belarus | OK | FIDE Lazavik report |
| 18 | Won the European Rapid in Portimao, Dec 5-6 | OK | [pool] (eP0KCftf 2026-12-05 to 12-06); chess-results |
| 19 | 9.5/11: eight wins, three draws, no losses | OK | https://s2.chess-results.com/tnr1488434.aspx?lan=1&art=9&snr=4&SNode=S0 ; FIDE report |
| 20 | FIDE calls it his biggest over-the-board title | OK | FIDE report |
| 21 | Field of 678 players | OK | FIDE report |
| 22 | Ivanchuk and Jobava in the field | OK | https://s2.chess-results.com/tnr1488434.aspx?lan=1&art=4&flag=30&SNode=S0 |
| 23 | Round-8 win over the interim leader Davtyan put him alone in front | OK | FIDE report |
| 24 | Drew his next two games with Black, won the last round with White | OK | FIDE report; chess-results player card |
| 25 | Five players finished half a point back on 9 (fixed) | OK | chess-results (ranks 2-6 on 9); FIDE report |
| 26 | Shant Sargsyan took silver on tiebreak | OK | chess-results; FIDE report |
| 27 | First prize EUR 5,000 | OK | FIDE report |
| 28 | FIDE describes him as a strong online player | OK | FIDE report |
| 29 | In November he beat Andreikin 12-8 in the SCC round of 16 | OK | https://chess.com/news/view/2026-speed-chess-championship-r16-lazavik-andreikin |
| 30 | Plans his debut at the 2027 European Individual Championship to raise his classical rating | OK | FIDE report (paraphrase, not a quote) |

## Story 3: Karthikeyan

| # | Claim | Verdict | Source |
|---|---|---|---|
| 31 | Karthikeyan rated 2655, No. 61 on the December list | OK | https://www.chess.com/news/view/december-2026-fide-rating-list ; PGN BlackElo 2655 |
| 32 | Leads on 6.5/8, 1.5 clear of Martirosyan and Sarana on 5 | OK (matches pool exactly) | [pool] |
| 33 | Three rounds left; the 12-player round robin ends Dec 11; Almaty | OK | [pool] |
| 34 | Round 8: beat Martirosyan with Black in 53 moves | OK | https://lichess.org/api/broadcast/round/vmkHxJXK.pgn ; [pool] |
| 35 | Martirosyan is an Armenian GM rated 2695 | OK | chess.com rating list; PGN WhiteElo 2695 |
| 36 | The endgame was level before 35.Nf4 | OK | round PGN engine eval (about -0.33) |
| 37 | Over half an hour against less than 4 minutes | OK | round PGN clocks (White 39:14 / 38:29; Black 3:55) |
| 38 | 35.Nf4 was a blunder | OK | round PGN comment "Blunder. Bh5 was best." |
| 39 | 35...Rxd4 won a pawn | OK | round PGN: White did not recapture (36.Bg2), and 36...Rxd3 37.Nxd3 was an even trade |
| 40 | His knight later landed on c3 | OK | round PGN 38...Nc3 |
| 41 | Converted while playing on the increment | OK | round PGN clocks (90+30) |
| 42 | Can afford three draws: no rival can do better than tie him | OK | [pool] arithmetic (8/11 against a maximum of 8 for Martirosyan, Sarana and Esipenko) |
| 43 | Martirosyan +26, the most in the top 100 | OK | chess.com rating list |

## Story 4: Svane

| # | Claim | Verdict | Source |
|---|---|---|---|
| 44 | "Brother of Rasmus Svane" | Removed | n/a |
| 45 | 7.5/9, 2.5 clear of Aravindh, Hakobyan and Suyarov on 5; Bacrot next on 4.5 | OK | [pool] |
| 46 | Standings table (8 rows) | OK (matches pool exactly) | [pool] |
| 47 | 10-player round robin ended Dec 6, in Tashkent | OK | [pool] |
| 48 | Only loss in round 6, to Vakhidov | OK | [pool] (a second loss would make 7.5/9 impossible) |
| 49 | Three straight wins: Aravindh (White), Korobov (Black), Begmuratov (White) | OK | [pool] |
| 50 | First place pays USD 10,000 | OK | https://presidentcup.uz/ |
| 51 | Svane finished 5th in 2025 on 4.5/9 | OK | https://en.chessbase.com/post/president-cup-2025-9 |
| 52 | Nihal won in 2025 with 7/9 and a two-point margin | OK | https://en.chessbase.com/post/president-cup-2025-9 |

Note (not a fact error): the London Classic article is still in the Svane story's `sources`, but no claim in that story relies on it any more.

## Move to remember

| # | Claim | Verdict | Source |
|---|---|---|---|
| 53 | Game 11 Sindarov-Gukesh; URL | OK | [pool] |
| 54 | Sindarov held the rook ending until 54.Rc4 | OK | ChessBase and FIDE game-11 reports |
| 55 | 54.Rc4 went after Black's e4 pawn | OK | PGN |
| 56 | 54.Rc4 Rd5 55.Rxe4 Rxa5 56.Rd4+ Kc6 57.e4 Ra2 | OK | https://lichess.org/api/broadcast/qfkdt8mn.pgn (exact match) |
| 57 | Outside passed a-pawn; White's king on e1 | OK | PGN |
| 58 | Black's rook kept the White king on the back rank | OK | PGN (the king moves e1-f1-g1) |
| 59 | Black's king took e4 and g4; the a-pawn ran to a3 | OK | PGN (63...Kxe4, 65...a3, 67...Kxg4) |
| 60 | FEN `8/3k4/p2r1p2/P1R3p1/4p1P1/4P3/8/4K3 w - - 6 54` (fixed) | OK | Replayed from PGN moves 1-53; halfmove clock 6 counts from 50...a6 |

## Horizon

| # | Claim | Verdict | Source |
|---|---|---|---|
| 61 | So vs Praggnanandhaa, SCC round of 16, Dec 9 | OK | https://www.chess.com/news/view/2026-speed-chess-championship-r16-firouzja-artemiev (the item's link) |
| 62 | The winner meets Lazavik in the quarterfinals | OK, but not on the linked page | https://chess.com/news/view/2026-speed-chess-championship-r16-lazavik-andreikin . The Firouzja-Artemiev page says only that Lazavik is in the quarterfinals, not who he plays |
| 63 | Lazavik calls So a small favourite but would prefer Pragg | OK, but not on the linked page | Lazavik-Andreikin article (quote). The Firouzja-Artemiev page has no Lazavik quote |
| 64 | Tiebreaks Dec 12 only at 7-7: four 15+10 games, then 10+5 and 3+2 until someone wins | OK | FIDE format page |

### So-Pragg horizon line under its new link
Every claim in the item is true and sourced, but no single page backs the whole item. The new link (Firouzja-Artemiev) supports the date and the round. It does not support the `why` text: it has no Lazavik quote and does not say So or Pragg will meet Lazavik. Its only Lazavik line is "Firouzja joins GMs Denis Lazavik and Hikaru Nakamura in the Quarterfinals." This does not block the issue. If the item should be backed by its own link, the writer can choose either option:
- Keep the new link and change `why` to something that page supports, e.g. "The winner reaches the quarterfinals, where Lazavik, Nakamura and Firouzja already wait."
- Or keep the current `why` and switch the link back to the Lazavik-Andreikin article. That page backs the quote and the "winner meets Lazavik" pairing, but not the Dec 9 date.

RESULT: PASS
