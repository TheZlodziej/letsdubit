# DUB-112: The Projects row and its menu while voices are made

Jakub, 24 Dec: "edit icon should go to the right side of that progress bar" and "delete button even though it's disabled, still gets highlighted".

## Why

In Projects, a project whose voices are being made showed Edit to the left of the percent and the progress bar, away from Delete and More. Its menu's Delete, though off, still turned red under the mouse.

## What happens

- The progress comes first, then Edit, Delete and More.
- Edit is in the same place as in every other row, so it doesn't move when the work starts or ends.
- Delete in a menu turns red under the mouse only when it can be pressed. The other menu items were right already. Back and Forward in the title bar no longer get lighter while they're off.
- Edit, Host party and Export project stay off until the voices are made. They did already (DUB-102); a test now follows them through every step.
- Reveal in File Explorer stays on: it only opens the folder.

## Standing rules

- Every mistake Jakub points out gets a regression test that fails without the fix.
- Ask before pushing or merging. Never commit to main or dev.
