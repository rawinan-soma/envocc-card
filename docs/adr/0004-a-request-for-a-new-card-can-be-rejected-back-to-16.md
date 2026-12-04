---
status: accepted, supersedes part of ADR 0003
---

# A request for a new card can be rejected back to 16

A user now picks their organization when starting a request of types 2–11, in the same step as the type, and the organization is fixed for the rest of the request. A request for a change of organization (type 11) can start from 15 as well as 16, so the old organization no longer cancels the card first, and the request goes straight to the new organization's admins instead of waiting with the old one until the user edits their organization at Request Status 1. With the organization fixed, a user who picks the wrong one would leave their request with admins who have nothing to do with it, and a Revert cannot move it. So we reversed ADR 0003's "cannot be ended early" for this one case: an admin at UNIT level or above whose organization holds the user may reject a request of types 2–11 at Request Status 1, 4 or 6, which sends the user to 16 to start again.

We chose to reject back to 16 over restoring the status the user started from. Starting the request already deleted the earlier government card and, except for type 2, the photo, and the Old card stopped being valid, so returning to 15 would bring back a card with no photo. A type 2 request started from 15 keeps its photo and leaves the Old card valid until its end date. For that case the owner decided (2026-12-04) that the Reject request ends the Old card too, so every rejected user is at 16 with no valid card, the same as a cancelled card, and the Revert 16 → 15 refusal holds for every type. For type 11 the user would also be holding the old organization's card while belonging to the new one. ADR 0003's reason for refusing a withdraw, that the earlier files would have to be kept aside and restored, still holds: a Reject request restores nothing.

We considered letting admins change a user's organization instead. We did not pick it because it needs a new admin edit of personal data, and the user is the one who knows where they now work.

## Consequences

- A rejected user re-sends their government card and photo. Nothing from the rejected request is restored.
- A Reject request sets every card of the user not valid. Only a type 2 request started from 15 still has a valid Old card at that point, and it loses the days left on it.
- The next request copies the Member Number of the latest issued card. A type 11 request rejected after step 7 gave a new number that no issued card carried, so that number is left unused (Member Numbers can have gaps).
- A type 11 request rejected for a reason other than a wrong organization cannot be started again as type 11, because the user is already in the new organization. The user starts a type 2–10 request instead and keeps their Member Number. The owner kept this as #61 states (2026-12-04).
- A user put at 16 by a Reject request cannot be Reverted to 15. That Revert stays for a card an admin cancelled.
- Rejecting is allowed only before Request Status 7. From 7 on, the new organization has accepted the request, and Reverts to 1, 6 or 7 are the only fixes, as in ADR 0003.
- Revert to 0 stays barred for types 2–11 (ADR 0003).
