# FAQ

> We want you to be able to check everything yourself. Every stake, flip, spin and payout is a public Solana transaction, and every finished game has a **Verify fairness** button. If something isn't answered here, ask us on X: [@DegenWild](https://x.com/DegenWild).

## The basics

### What is DegenWild?
A PvP arena on Solana with two games:

- **Coinflip battles**: two players stake the same amount, a provably fair coin decides who takes the pot.
- **Jackpot**: everyone puts SOL into one pot. Your share of the pot is your chance to win it all. It comes in two sizes: **Degen Mode** (0.05 to 10 SOL) and **Whale Mode** (2.5 to 50 SOL).

You play against other players, not against us. The only exception is Degen Bot, our house player, and only when you choose to call it in (see below).

### Is this real money?
Not yet. DegenWild currently runs on Solana **devnet**, where SOL is free play money with no value. You can try everything with the free demo wallet. Real SOL (mainnet) comes later, once the program has been fully checked and tested (see "Has the code been audited?" below).

### When does DegenWild move to mainnet?
The arena is fully working on **devnet** today, with free play money, so everyone can try it with nothing at stake. The move to real SOL is funded by the **$WILD creator rewards**: the progress bar at the top of the site shows them live, read straight from mainnet. Once they reach **4 SOL**, we start the switch (deploying the program to mainnet and funding the house). Fees from devnet games are play money and don't count.

### Who can play?
Only adults: you must be **18 or older** and allowed to play games of chance where you live. That's your responsibility to check. You confirm you're 18+ when you connect a wallet.

### Do I need an account?
No. Your wallet is your account. You can optionally pick a username, which is stored on-chain so everyone sees the same name.

## Coinflip

### How does a coinflip battle work?
1. A player **creates** a battle: picks Heads or Tails and a stake between **0.05 and 10 SOL**. The stake goes straight into an escrow account owned by the program, not into anyone's wallet.
2. Another player **joins** with the same stake on the other side. Joining also requests the random number that decides the flip.
3. As soon as the random number arrives, the coin flips. The **winner gets the whole pot minus a 3.5% fee**, sent automatically to their wallet.

### Why does the lobby show only half the pot?
The amount on an open battle is the **creator's stake**, which is what you need to match to join. Once you join, the pot is twice that amount.

### Can I cancel my battle?
Yes, as long as nobody has joined. Cancelling returns your full stake (you only pay Solana's tiny network fee). Once someone joins, the flip can't be stopped.

### What happens if the random number never arrives?
If the randomness hasn't arrived **750 slots (about 5 minutes)** after the join, both players can be refunded in full. Nobody wins or loses, and anyone can trigger the refund.

### Who is Degen Bot?
Degen Bot is DegenWild's house player, using the platform's own house wallet. If nobody joins your battle, you can click **"Play the house now"** and it joins with its own SOL. Same rules, same ORAO randomness: it can't see or influence the result, so it wins about half the time and loses about half the time. It only joins battles **up to 0.5 SOL**, and its games don't count for Top Wagers or the wager race. Degen Bot plays on devnet now and will also play on mainnet.

### Who sends the winnings?
The program does. Paying out ("settling") can be triggered by anyone, but the program always pays the **winner** stored on-chain. Nobody can redirect the money. The winner's own page and our server both trigger it automatically, so you get paid even if you close the tab.

## Jackpot

### How does the jackpot work?
1. Put between **0.05 and 10 SOL** into the current round (Degen Mode), or **2.5 to 50 SOL** in Whale Mode. You can add more until you reach the maximum per round.
2. Every lamport you put in is one ticket, so **your chance to win = your share of the pot**. Put in 1 SOL of a 4 SOL pot and you have a 25% chance.
3. When a **second player** joins, a **2-minute countdown** starts. Up to 24 players can join a round.
4. When the countdown ends, the round locks and requests a random number. The winning ticket decides the winner, who gets the **pot minus 3.5%**, paid automatically.

### What's the difference between Degen Mode and Whale Mode?
They're two separate pots with the same rules. **Degen Mode**: 0.05 to 10 SOL per player per round. **Whale Mode**: 2.5 to 50 SOL per player per round. Each has its own rounds and wheel. Both show up in the same Recent jackpots list, where Whale rounds have a WHALE tag.

### Can I leave a jackpot round?
Only if you're the only player and the countdown hasn't started yet. You get your stake back in full. Once a second player joins, the round runs to the end.

### What's the small extra amount when I open a round?
The first player of a round pays the round account's storage deposit (about 0.0075 SOL). It's returned to that player when the round closes.

## Provably fair

### How is it provably fair?
The result doesn't come from us or from the players. It comes from **ORAO VRF**, a verifiable random function service on Solana:

- When a coinflip is joined (or a jackpot countdown ends), the program asks ORAO's on-chain program for a random number.
- ORAO's network produces the number and signs it. The signatures prove it was generated correctly and wasn't picked by anyone.
- The finished random number is stored in a public account on Solana, and our program reads it from there to decide the winner.

The request is made at the moment of joining or locking the round, so nobody knows the result in advance, and nobody can retry until they get a result they like.

### How exactly is the winner calculated?
It's simple maths you can redo yourself:

- **Coinflip**: take the **first byte** of the random number and look at its last bit. **0 = Heads, 1 = Tails.** If it matches the creator's side, the creator wins; otherwise the opponent wins.
- **Jackpot**: read the **first 16 bytes** of the random number as a number (little-endian) and divide by the total pot in lamports. The **remainder** is the winning ticket. Players' tickets are laid out in join order: the first player owns tickets 0 to their stake, the next player the following range, and so on. Whoever owns the winning ticket wins.

### Can DegenWild pick or change the result of a game?
No. The outcome comes from ORAO's random number and the rules above, enforced by the program. The program has no function that lets anyone, including us, choose a result or withdraw players' escrow: it only pays the winner, or refunds the players.

### How can I check a game myself?
- Every finished game has a **Verify fairness** button: it re-checks ORAO's signatures and recalculates the winner in your browser, straight from Solana.
- Every game has a **Replay**, and every payout links to its transaction on Solana Explorer.
- On the explorer you can see the stakes going into escrow, the randomness request, ORAO's fulfilled random number and the payout.
- The program runs on Solana, so every one of its transactions is public. Look it up on Solana Explorer by its Program ID: `6Gv48CrXyPgqNtJsPgAW95ynm6CvbvjkB5x2p3ru2dYV`.

## Fees and money

### What are the fees?
**3.5% of the pot**, in both coinflip and jackpot, taken only when a game is paid out. It goes to the platform treasury. Refunds and cancellations have no fee. Once DegenWild is on mainnet, winners who hold **100K $WILD** pay **2.5%** instead.

In plain numbers: on average, a player gets back **96.5%** of what they stake over many games. That 3.5% is how the platform makes money. There's no other hidden edge.

### Are there other costs?
Only Solana's network fees (fractions of a cent). When you join a coinflip, your transaction also pays ORAO's small fee for the random number.

### Where is my money while a game runs?
In an **escrow account owned by the program** (one per battle or jackpot round), not in our wallet. Only the program's rules can move it: to the winner, back to the players as a refund, or the fee to the treasury.

### What are the minimum and maximum stakes?
- Coinflip: 0.05 to 10 SOL.
- Jackpot (Degen Mode): 0.05 to 10 SOL per player per round.
- Jackpot (Whale Mode): 2.5 to 50 SOL per player per round.

## $WILD token

### What is $WILD?
The DegenWild community token, launched on pump.fun. **Coinflip and jackpot are always played in SOL.** $WILD is for rewards and perks, and for future game modes that are played only with $WILD.

### What do $WILD holders get?
- Your name on the top 100 holder leaderboard.
- **From mainnet**: hold **100K $WILD** for a 2.5% fee on your wins instead of 3.5%, and a **unique username** (both 48 h after the mainnet switch).
- **From mainnet**: entry to the weekly wager race (hold **100K $WILD**).
- Later: rewards, holder badges and colours, coin skins, wheel patterns and votes on new features.

### Where is the official contract address?
**3n3TL9qLnZgjTGwppzUjFLF4AT3jDBm57gngyoihpump** (Solana mainnet, on pump.fun). It's in the banner at the top of degenwild.app (tap to copy), in the #official-links channel in our Discord and on our X. Any other address is fake. We'll never DM you first, never run a presale and never ask for your seed phrase.

## Wager race

### How does the wager race work?
The **top 25 players by amount wagered** in each race split the prize pool: **20%, 12%, 10%**, then **4% each for 4th to 10th** and **2% each for 11th to 25th**. The **first race starts when DegenWild switches to mainnet** (real SOL); after that, races run weekly from Monday to Monday (00:00 UTC). You need to hold 100K $WILD when the race ends. The prize pool is **20 SOL per race**, in real SOL.

### What counts toward the race?
Every coinflip and jackpot you play, with three rules to keep it fair:

- **No self-play.** Playing against your own wallets disqualifies you.
- Coinflips against the **same opponent count up to 10 SOL per race**. Playing the same person again doesn't add more.
- Games against Degen Bot don't count.

We check the top 25 before every payout.

### Are all players on devnet real?
No. While DegenWild is on devnet, some games are played by automated demo wallets to show how the arena works. They'll be switched off on mainnet.

## Wallet, data and privacy

### Is it safe to connect my wallet?
Connecting only shares your public address. Your wallet asks you to approve **every** transaction, and DegenWild never sees your keys. We never ask for your seed phrase. Always check you're on **{{DOMAIN}}**.

### My wallet says "Request blocked" or "This dApp could be malicious". Why?
DegenWild runs on Solana **devnet**, but most wallets are set to mainnet by default. On mainnet our program doesn't exist yet, so your wallet can't check what the transaction will do and blocks it to be safe. Switch your wallet to devnet: in **Phantom**, go to **Settings → Developer Settings**, turn on **Testnet Mode** and pick **Solana Devnet**. In other wallets, switch the network to devnet. Or press **"Try it free"** to play with a ready-made demo wallet, no setup needed.

### My wallet shows a warning about the site. Why?
Wallets like Phantom flag new or unreviewed websites. DegenWild's domain is new, and we're working on getting it reviewed. If you see a warning, double-check the address is exactly {{DOMAIN}}.

### What does "Sign in to chat" do?
It asks your wallet to sign a one-time text message that proves you own the address. **It's not a transaction and costs nothing.** Chat messages are stored in our database and are public to everyone on the site.

### What do you store about me?
- **On Solana (public, by design):** your games, stakes, payouts and your username if you set one.
- **In our database:** your wallet address with when we first and last saw it and a visit count (for player stats), and any chat messages you send.
- **In your browser:** settings like sound, seen pop-ups and your 18+ confirmation, plus a cache of public game history so pages load faster.

We don't store emails, names or IP addresses in our database. Our hosting providers (Vercel and Supabase) keep their standard server logs.

### What is the demo wallet?
A throwaway wallet created in your browser, filled with free devnet SOL so you can play without installing anything. Its key is kept only in your browser. Never send real funds to it.

## Safety and responsible play

### Has the code been audited?
Not by an outside audit firm (yet). Here's what we do instead, and before real SOL is at stake on mainnet:

- **Automated tests**: every instruction that moves money (create, join, cancel, settle, refund, jackpot entries and payouts) is covered by a test suite that runs against the real program.
- **Line-by-line review** of every part that holds or pays out SOL: escrow, payouts, fees and refunds.

An external audit is something we'd like to add as DegenWild grows. If we do one, we'll publish the full report.

### Play responsibly
These are games of chance: over time, the fee means you lose 3.5% of what you stake on average. Only play with money you can afford to lose, set yourself limits, and take breaks. If gambling stops being fun, stop playing and talk to someone you trust or a local support service.
