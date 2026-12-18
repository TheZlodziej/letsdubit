# Gameplay tests: Players join by code

Three points of view: host desktop (H), player desktop (D), player browser (B).

GP1 Full lobby from three seats
Setup: relay in Docker; H hosts from the desktop app; D is a second desktop app instance with its own data folder; B is a browser on the web client (Vite or Docker) opening the join link.
Steps: 1. H hosts. 2. B opens /j/<code>, types Ola, Join party. 3. D joins with the code as Marek. 4. Look at all three.
Expected: H's People lists Ola (Browser, Mic ready) and Marek (Desktop); B and D see the host, each other and "(you)".

GP2 Screens match the canvas
Compare P1, P2 (both B and D) and H4 with players against the canvas, dark and light.

GP3 Name taken, then rejoin
Steps: 1. A bot joins as Sam and stays. 2. B tries Sam: "Sam is already in this lobby". 3. Kill the bot. 4. After 30 s B joins as Sam.
Expected: B gets Sam's place (same peer); H sees Sam connected again.

GP4 Host leaves
Steps: H closes the app. Expected: B and D show "The party ended."

GP5 Eight people
Steps: 7 bots join; an eighth gets "This party is full (8 people)".
