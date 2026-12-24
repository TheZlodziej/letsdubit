# DUB-116: Join by the address as the lobby shows it

Jakub, 24 Dec: "Start fixing serious ones". This is number 2 in the simplicity test's report, found by all three testers.

## The bug

A local lobby shows its address without https://: 192.168.1.20:6767. A friend who types that in Join a party > Local can't join:

- In the app: "Use an address that starts with ws:// or wss://", and Join party stays off.
- On the website the address and the port are two fields. The first digit after the colon was taken as the whole port, and the rest went back to the address: 192.168.1.20767 : 6.

## What happens now

- The app joins by the address with nothing in front. Without a port it uses 6767, the usual one. Addresses with ws://, wss://, http:// or https:// work as before, and so does the browser link.
- On the website, typing the colon goes on to the port, with the old port selected, so the next digits replace it. Pasting a whole address still fills both fields.
- Online's Server field still needs ws:// or wss://.

Nothing looks different.

Tests: `tests/ui/address-as-shown.test.tsx`.

Gameplay test: host a Local party, then on another computer type the address exactly as the lobby shows it, once in the app and once on the website.
