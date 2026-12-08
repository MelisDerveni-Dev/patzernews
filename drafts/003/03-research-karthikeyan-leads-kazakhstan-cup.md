VERDICT: OK

Story holds up: the pool (computed from PGN) and the round-8 PGN, which I opened, both confirm the lead and the result. Weak spots: no news report on the Finals could be found or opened (kazchess.kz shows only a loading shell, and the Lichess broadcast HTML pages return 403). The prize fund, qualification route and quotes are therefore unsourced and should not be written.

## Event
- Kazakhstan Chess Cup 2026, Finals, Open section. 12-player round robin in Almaty, Kazakhstan, December 1-11. Classical. [pool]
- A 12-player round robin has 11 rounds, so after round 8 three rounds remain (rounds 9-11, ending December 11). [pool: format + end date; round count is arithmetic]
- Time control 90+30. [https://lichess.org/api/broadcast/round/vmkHxJXK.pgn]
- Background: the Atyrau Masters (October 12-20, won by Emin Ohanyan, who also plays in these Finals) was "the third stage of the Kazakhstan Chess Cup", with a first prize of 9 million tenge (about US$20,000) for that stage. The article does not say how players qualify for the Finals or what the Finals prize fund is. [https://en.chessbase.com/post/atyrau-masters-2026-r9]

## Standings after round 8 [pool, collected 2026-12-08T13:48Z]
- Karthikeyan, Murali 6.5/8
- Martirosyan, Haik M. 5/8; Sarana, Alexey 5/8
- Makhnev, Denis 4.5/8
- Esipenko, Andrey 4/7; Nogerbek, Kazybek 3.5/8; Sapenov, Daniyal 3/7; Sklokin-Bagiyan, Sergey 3/7
- Karthikeyan leads by 1.5 points with three rounds left. [pool]
- Caveat: two round-8 games had no result in the PGN when I opened it: 8.1 Sklokin-Bagiyan vs Esipenko and 8.2 Sapenov vs Paravyan, both "*". That is why Esipenko, Sapenov and Sklokin-Bagiyan show 7 games. Even with a win, Esipenko would reach only 5/8, so the 1.5-point lead stands either way. Get a fresh pool before publishing. [https://lichess.org/api/broadcast/round/vmkHxJXK.pgn]
- Other round-8 results: Makhnev-Ohanyan 1/2, Urazayev-Sarana 1/2, Nogerbek-Ansat 1/2. [https://lichess.org/api/broadcast/round/vmkHxJXK.pgn]

## Karthikeyan's path
- Wins listed in the pool: round 3 vs Paravyan (White), round 5 vs Sapenov (White, Najdorf), round 7 vs Urazayev (White), round 8 vs Martirosyan (Black). [pool]
- Data gap: four wins cannot add up to 6.5/8 without a fifth win (5 wins + 3 draws = 6.5). The pool's decisive_games list seems to start at round 3, so a round-1 or round-2 game is probably missing. Do not state his win/draw count or call him unbeaten. Use only the 6.5/8 total. [pool]

## Martirosyan rating angle
- "The biggest rating gainer among the top 100 this month is Armenian GM Haik Martirosyan who gained 26 points to reach 2695." [https://www.chess.com/news/view/december-2026-fide-rating-list]
- Same table: Martirosyan No. 33 on the December list. Karthikeyan is 2655 (-3), No. 61. [https://www.chess.com/news/view/december-2026-fide-rating-list]
- The PGN headers agree: WhiteElo 2695 (Martirosyan), BlackElo 2655 (Karthikeyan). [https://lichess.org/api/broadcast/round/vmkHxJXK.pgn]
- Losing to an opponent rated 40 points lower costs him rating points, which is a step back from 2700. My rough calculation with the FIDE formula (K=10) is about -5 to -6 for this game alone. That is my own calculation, not from a source. Use "costs him points" in the text, not a number.
- In Almaty before round 8 he had wins over Urazayev (round 4, Black) and Sklokin-Bagiyan (round 5, White). [pool]

## Key game: Martirosyan 0-1 Karthikeyan, round 8 (backup Move to remember)
Source for all of this: [https://lichess.org/api/broadcast/round/vmkHxJXK.pgn]. Moves, clocks and engine comments come from the broadcast PGN. Game page: https://lichess.org/broadcast/kazakhstan-chess-cup-2026-finals-open/round-8/vmkHxJXK/kzPn8Ipn (returned 403 for me; I opened the same game through the round PGN API).
- Semi-Slav, Moscow Variation (D43), 53 moves, played 2026-12-08.
- Moves 1-16: 1.d4 d5 2.Nf3 Nf6 3.c4 e6 4.Nc3 c6 5.Bg5 h6 6.Bxf6 Qxf6 7.e3 g6 8.Qd2 Bg7 9.e4 O-O 10.e5 Qd8 11.Rd1 Nd7 12.cxd5 exd5 13.Bd3 f6 14.e6 Qe7 15.Bxg6 Qxe6+ 16.Ne2 f5
- Queens came off on move 22 (22...Qxf4 23.Nxf4). White gave up his knight for Black's g7 bishop (24.Ne6 Rf7 25.Nxg7 Kxg7). The engine had the position about level through move 30.
- Clock story (from the PGN's clock values): Karthikeyan spent heavily early on. He had 8:28 left after move 21 and 3:39 after 33...Ne4, while Martirosyan still had about 38-39 minutes. So Black was playing on the 30-second increment while White had over half an hour.
- Key moment, move 35: after 34.Ng2 Ng5 (black knight hitting the bishop on f3), Martirosyan played 35.Nf4??. The PGN comment says "Blunder. Bh5 was best." The engine went from -0.33 to -3.11.
- 35...Rxd4 won the d4 pawn. The game went 36.Bg2 Rxd3 37.Nxd3 Ne4 38.Bf1 Nc3, and Black's knight landed on c3, deep in White's position.
- Why White did not recapture 36.Rxd4 (my own board reading from the PGN, not in a source, so the writer or editor should check it on a board): 36.Rxd4 Nxf3+ takes the f3 bishop with check, and the knight on f3 also hits the rook on d4. Once the d3 rook has moved to d4, nothing defends f3.
- Finish: Black won a queenside pawn (46...Nxa4), traded rooks (47...Re3 48.Rxe3 dxe3+ 49.Kxe3), pushed the a-pawn (50...a4 51...a3), and took on c4 with check (52...Nxc4+). White resigned after 53...b5.
- Club-player lesson the PGN supports: a level endgame went wrong for the player with the big clock lead after one careless knight move. The player in time trouble still punished it at once.
- Suitability vs the game-11 World Championship pick: usable as a backup. The moment (move 35) is clear and the engine comment is in the PGN, but no published annotation or quote explains the idea. "Why it works" rests on the PGN's engine verdict plus the fork line above.

## Not found / do not write
- No quotes from either player.
- No Finals prize fund, and no word on what the winner qualifies for.
- No news article about the Finals: searches gave only the Atyrau and Oskemen stages and the 2025 Final.

SOURCES:
- https://lichess.org/api/broadcast/round/vmkHxJXK.pgn
- https://www.chess.com/news/view/december-2026-fide-rating-list
- https://en.chessbase.com/post/atyrau-masters-2026-r9

WATCH: https://lichess.org/broadcast/kazakhstan-chess-cup-2026-finals-open/RK4Hpyz4
