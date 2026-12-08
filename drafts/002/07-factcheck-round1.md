# Fact-check: issue 002 (drafts/002/04-draft.json)

Checked 2026-12-07 against `data/pool/2026-12-06.json` (collected 2026-12-06T18:21Z), the three 03-research files and pages opened with WebFetch today.

**Main finding:** game 11 has been played since the pool was collected. Gukesh beat Sindarov with Black in 68 moves on 7 December, so the score is now **Sindarov 6, Gukesh 5** with three games left. Three sources confirm it:
- https://lichess.org/api/broadcast/qfkdt8mn.pgn ([Round "11.1"], 0-1, ends 68...Kf4)
- https://theweekinchess.com/chessnews/events/world-chess-championship-2026 ("Gukesh finally managed to beat Sindarov in game 11")
- https://www.chess.com/news/view/2026-fide-world-chess-championship-game-11 (dated 7 December. It reports the score as 6-5, says Sindarov needs 1.5 and Gukesh needs 2.5 of 3 to win outright, and that game 12 is on Tuesday 8 December with Gukesh as White)

Every claim below that depends on "6-4, four games left, Gukesh winless" is now wrong. The pool still says 6-4, so the draft's WCC standings match the pool but no longer match reality. The pool needs to be re-collected with `npm run collect`, which is a code-only write.

## Claims

| # | Field | Claim | Verdict | Source / correction |
|---|---|---|---|---|
| 1 | subject | Sindarov 1.5 points from the title | OK | Still true at 6 points (6 + 1.5 = 7.5). Score 6-5 per https://www.chess.com/news/view/2026-fide-world-chess-championship-game-11 |
| 2 | subject | Carlsen shares first in London | OK | [pool] 1V1OT8Fs. https://theweekinchess.com/chessnews/events/16th-xtx-markets-london-chess-classic-2026 |
| 3 | preheader | Oro's 5/5 start in Argentina | OK | [pool] F1ykJlgW |
| 4 | preheader | The queen trade started Sindarov's lead | OK | Game 5 was the first decisive game (3-2). https://www.chess.com/news/view/2026-fide-world-chess-championship-game-5 |
| 5 | intro | Sindarov leads Gukesh 6-4 after a game 10 draw | WRONG | After game 11 the score is Sindarov 6, Gukesh 5, because Gukesh won game 11. Lichess PGN, TWIC, Chess.com game 11 |
| 6 | intro | Sindarov can clinch the world title as early as game 12 on 8 December | WRONG | At 6-5 his maximum after game 12 is 7. The earliest he can clinch is game 13 on Thursday 10 December, with 1.5 from games 12-13. Score: Chess.com game 11. Schedule: https://en.chessbase.com/post/world-championship-2026-live (per research) |
| 7 | intro | Carlsen shared first in London's Super Rapidplay | OK | [pool]. TWIC LCC page |
| 8 | intro | 13-year-old Faustino Oro started 5/5 in Argentina | OK | [pool]. https://en.wikipedia.org/wiki/Faustino_Oro (born 14 Oct 2013) |
| 9 | s0 headline | Gukesh draws with White | OK (stale lead) | Game 10 drawn: https://lichess.org/api/broadcast/qfkdt8mn.pgn. The news now is Gukesh's game 11 win |
| 10 | s0 headline | Sindarov is 1.5 points from the title | OK | Still 1.5 at 6 points. Chess.com game 11 |
| 11 | s0 body | Gukesh drew game 10 with White in 43 moves | OK | Lichess PGN (10.1, 1/2-1/2, 43 moves) |
| 12 | s0 body | Sindarov still leads 6-4 | WRONG | 6-5 after game 11. Lichess PGN, TWIC, Chess.com game 11 |
| 13 | s0 body | with four games left in Geneva | WRONG | Three games are left (12-14). Chess.com game 11 |
| 14 | s0 body | Gukesh has not won a game in the match | WRONG | Gukesh won game 11 with Black (0-1, 68 moves, 7 Dec). Lichess PGN, TWIC, Chess.com game 11 |
| 15 | s0 body | He has two Whites left, in games 12 and 14 | OK | Lichess PGN (12.1 and 14.1 have Gukesh as White). Chess.com game 11 |
| 16 | s0 body | The first player to 7.5 points wins the title | OK | https://www.fide.com/salesforce-fide-world-championship-match-2026-schedule-format-and-prize-fund-confirmed/ |
| 17 | s0 body | Sindarov needs 1.5 points from games 11-14 | WRONG | He needs 1.5 from games 12-14. Chess.com game 11 |
| 18 | s0 body | Sindarov can clinch as early as game 12 on 8 December | WRONG | Earliest is game 13 on 10 December (see #6) |
| 19 | s0 body | Gukesh needs 3 points to force rapid tiebreaks | WRONG | He needs 2 from 3 (5 + 2 = 7 against 6 + 1 = 7). Arithmetic from the 6-5 score. Chess.com game 11 says a 7-7 finish goes to a rapid playoff |
| 20 | s0 body | Gukesh needs 3.5 to win outright | WRONG | 2.5 from 3. Chess.com game 11: "2.5 of the remaining 3 points to win outright" |
| 21 | s0 body | Tiebreaks on 12 December | OK | FIDE schedule page. ChessBase live page (per research) |
| 22 | s0 body | That means at least two wins just to reach tiebreaks | WRONG | One more win plus two draws (2 points) now forces tiebreaks |
| 23 | s0 body | Game 11 is on Monday 7 December, with Sindarov as White | WRONG (stale) | The date and colour are right, but the game has been played: Sindarov 0-1 Gukesh, 68 moves. Lichess PGN, Chess.com game 11 |
| 24 | s0 why | If Sindarov clinches, he takes the title without Gukesh having won a game | WRONG | Gukesh won game 11 |
| 25 | s0 why | Game 12: Gukesh has White | OK | Lichess PGN. Chess.com game 11 |
| 26 | s0 why | Game 12 is the first game in which the match can end | WRONG | At 6-5 neither player can reach 7.5 or finish level at 7-7 after game 12. The earliest end is game 13 |
| 27 | s0 standings | Sindarov 6, Gukesh 4 | WRONG (matches pool, out of date) | Matches [pool] exactly, but the pool predates game 11. The live score is 6-5. Re-collect the pool, then use the new pool standings |
| 28 | s1 headline/body | Carlsen, Nihal Sarin and Vachier-Lagrave are joint winners, all on 9/10 | OK | [pool]. TWIC LCC page ("1st-3rd (9/10) ... shared first") |
| 29 | s1 body | No tiebreaks; tied players share prize money equally | OK | https://www.londonchessclassic.com/lcc2026-super-rapid (per research quote) |
| 30 | s1 body | Giri and A.R. Saleh Salem half a point back on 8.5 | OK | [pool]. TWIC LCC page |
| 31 | s1 body | 10-round open at 15+10, played 5-6 December | OK | londonchessclassic.com/lcc2026-super-rapid (per research). [pool] dates 2026-12-05 to 12-06. TWIC (15m+10s) |
| 32 | s1 body | Alongside the ten Masters players | OK | https://chessbase.in/news-bites/carlsen-will-play-at-the-london-rapid-in-december-2026 (per research) |
| 33 | s1 body | Abdusattorov, the Masters winner, scored 8 | OK | [pool]. Masters win: https://zamin.uz/en/sport/228924-nodirbek-abdusattorov-wins-london-chess-classic-2026.html, TWIC LCC page |
| 34 | s1 why | Nihal scored 5/9 in the Masters | OK | TWIC LCC page: Masters final table, Nihal Sarin 5 points, 4th of 10, 9 rounds. This URL is not in the story's `sources`. Add it |
| 35 | s1 why | His London debut in the Masters | OK | chessbase.in Carlsen article (per research: "making his London Chess Classic debut") |
| 36 | s1 why | Days later he matched Carlsen point for point over 10 rounds of rapid | OK | The Masters ended 4 Dec (Chess.com report dated 5 Dec 02:25Z) and the rapid ran 5-6 Dec. Both scored 9/10 [pool] |
| 37 | s1 standings | Carlsen 9, Nihal 9, MVP 9, Giri 8.5, Salem 8.5 | OK | Matches the [pool] top 5 exactly (names and scores) |
| 38 | s2 headline | Faustino Oro, 13, starts 5/5 | OK | [pool]. Wikipedia |
| 39 | s2 body | 101st Argentine Championship final in La Plata, 12 players, 11-round round robin, 2-11 December | OK | https://federacionargentinadeajedrez.org/finalarg26/ (per research). [pool] |
| 40 | s2 body | Leads Flores by 0.5 and Perez Ponsa by 1.5 | OK | [pool] |
| 41 | s2 body | Flores is the defending champion | OK | https://442.perfil.com/noticias/polideportivo/el-proximo-desafio-de-faustino-oro-cuando-vuelve-a-jugar-y-contra-quienes.phtml |
| 42 | s2 body | Oro became a GM in May, the second-youngest ever | OK | https://442.perfil.com/noticias/polideportivo/faustino-oro-vencio-a-candela-francisco-y-lidera-el-campeonato-argentino-superior-en-la-plata.phtml. Wikipedia |
| 43 | s2 body | Oro is the second seed at 2554, behind Flores | OK | FADA finalarg26 (Flores 2568 seed 1, Oro 2554 seed 2) |
| 44 | s2 body | R4: beat co-leader Peralta with Black in 38 moves, a Nimzo-Indian | OK | https://lichess.org/api/broadcast/round/RorH7i1o.pgn (per research). [pool] 4.6. Co-leaders on 3/3: Perfil 4 Dec |
| 45 | s2 body | His d-pawn took on e4, f3 and g2 before Peralta resigned | OK | RorH7i1o PGN (21...dxe4, 24...exf3, 29...fxg2), per research |
| 46 | s2 body | R5: beat Mareco with White in 44 moves | OK | https://lichess.org/api/broadcast/round/R6ngCY9G.pgn (per research). [pool] 5.6 |
| 47 | s2 body | Mareco is the 2024 champion | OK | https://en.chessbase.com/post/argentine-championship-2024-report (per research). This URL is not in `sources` |
| 48 | s2 body | Two years ago, aged 11, he finished 4th in this final | OK | ChessBase 2024 report (6.5/11, 4th) (per research) |
| 49 | s2 why | Oro would be the youngest Argentine champion ever | OK | Perfil 4 Dec ("youngest Argentine champion in the event's history") |
| 50 | s2 why | Flores, 44, has eight titles, level with Najdorf, and a ninth would make him the sole record holder | OK | Perfil preview (el-proximo-desafio). The research notes that Perfil's round 1 piece contradicts this ("would tie"). The preview is the more specific source |
| 51 | s2 why | Six rounds left | OK | [pool] 5 played. FADA 11 rounds |
| 52 | s2 standings | Oro 5, Flores 4.5, Perez Ponsa 3.5, Peralta 3, Mareco 2.5, Villca 2.5, Cumpe 2, M. Perez 2 | OK | Matches [pool] F1ykJlgW exactly |
| 53 | move title | Game 5: Gukesh's 31...Qd2, the queen trade that lost | OK | https://en.chessbase.com/post/world-championship-2026-5. Chess.com game 5. https://theweekinchess.com/twic-news-feed/gukeshs-carelessness-in-time-trouble-costs-him-game-5 |
| 54 | move text | Sindarov-Gukesh, game 5, move 31 | OK | Lichess PGN 5.1 |
| 55 | move text | About 10 minutes left against Sindarov's 21 | OK | ChessBase game 5: Gukesh "about ten minutes", Sindarov "21 minutes". Lichess PGN clocks: Gukesh 0:10:32 after 30...Rd8, Sindarov 0:21:28 after 31.f3. Gukesh had 0:07:57 after playing 31...Qd2 |
| 56 | move text | Gukesh offered the queen trade with 31...Qd2 | OK | Lichess PGN. ChessBase |
| 57 | move text | White's h6 pawn had fixed Black's h7 pawn as a target | OK | FEN (white pawn on h6 blocks h7). Chess.com game 5 calls h6 "a key wedge" |
| 58 | move text | After 33.axb5 axb5 the a-file was open | OK | Lichess PGN (no pawns left on the a-file after 33...axb5) |
| 59 | move text | The rook reached the back rank with 34.Ra8+ and took on h7 two moves later | OK | Lichess PGN: 34.Ra8+ Ke7 35.Rh8 Rd8 36.Rxh7 |
| 60 | move fen | `3rk3/5p1p/p3p1pP/1p2P1P1/P1p5/2P1QPK1/1P1q4/R7 w - - 1 32` | OK | I replayed it from the PGN in research. Every square, the side to move, the halfmove clock and the move number check out. Seven pawns each, as ChessBase states |
| 61 | move url | game-5 URL | OK | [pool] decisive_games 5.1 |
| 62 | horizon[0] | European Blitz, 7 Dec, 13 rounds, 3+2, Portimao | OK | https://erbcc2026.com/ |
| 63 | horizon[0] | Follows the European Rapid, whose entrants included Jobava, Ivanchuk and Lazavik | OK | [pool] eP0KCftf players field. erbcc2026.com headline "Lazavik is European Rapid Champion" |
| 64 | horizon[1] | So vs Praggnanandhaa on 9 Dec | OK | https://www.chess.com/news/view/2026-speed-chess-championship-r16-firouzja-artemiev ("Wednesday, December 9") |
| 65 | horizon[1] | Two top-10 players | OK | https://www.chess.com/news/view/december-2026-fide-rating-list: So No. 6 (2757), Praggnanandhaa No. 9 (2751). This URL is not the horizon URL, but it supports the claim |
| 66 | horizon[1] | Meet for a quarterfinal place | OK | Chess.com SCC article (Round of 16 match) |
| 67 | horizon[1] | Firouzja is already through and waits for the winner of Caruana vs Sindarov | OK | Chess.com SCC article: he "will play the winner of Caruana vs. Sindarov" |
| 68 | horizon[2] | Freestyle Friday knockout, 11-18 Dec | OK | https://www.chess.com/news/view/yakubboev-wins-freestyle-friday-dec-4-2026 ("December 11 and 18"). FIDE Road to Weissenhaus |
| 69 | horizon[2] | Nepomniachtchi, Duda and Niemann are in the field | OK | Chess.com Yakubboev article (listed among the six who "secured their places in the knockout") |
| 70 | horizon[2] | One more Open spot at the 2027 Freestyle World Championship, plus a Women's spot | OK | https://www.fide.com/road-to-weissenhaus-2027-final-qualification-path-confirmed/ ("The winner of the knockout stage in each field will qualify"). The cited Chess.com URL does not state the spots. Consider citing the FIDE page instead |

## Notes (not errors)
- The cited URLs miss some supporting sources. TWIC LCC page for #34, ChessBase 2024 report for #47, Chess.com rating list for #65 and FIDE Road to Weissenhaus for #70 all support claims, but none is in the issue's `sources`/`url`. Add them if the contract requires on-page sourcing.
- The WCC story's sources should add https://www.chess.com/news/view/2026-fide-world-chess-championship-game-11 once the story is rewritten.

RESULT: FIX

Fix list:
1. Game 11 has been played: Gukesh won with Black (0-1, 68 moves, 7 Dec). Score is now Sindarov 6, Gukesh 5 with three games left. This affects #5, #12, #13, #14, #23, #24.
2. Run-in maths at 6-5: Sindarov needs 1.5 from games 12-14 (#17). Gukesh needs 2 from 3 to force tiebreaks and 2.5 to win outright (#19, #20). One win plus two draws forces tiebreaks, not "two wins" (#22).
3. Earliest clinch is game 13 on Thursday 10 December, not game 12 on 8 December (#6, #18). Game 12 is not a game in which the match can end (#26).
4. WCC standings (#27): re-run `npm run collect` so the pool shows 6-5, then copy the new pool standings. The draft must not diverge from the pool, and the current pool is out of date.
5. Rewrite the intro and the story 0 headline/why around the game 11 result. Game 10 is no longer the latest news.
