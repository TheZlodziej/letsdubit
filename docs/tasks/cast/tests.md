# Tests: DUB-9

| Test | Covers |
| --- | --- |
| tests/contract/core_host.rs: a_new_cast_starts_with_nobody_and_parts_are_shared | every character starts on nobody; host, player and original parts reach players |
| a_cast_set_before_the_lobby_opens_sends_nothing_yet | the cast is kept before hosting, nothing sent |
| someone_who_leaves_frees_their_parts_but_a_dropout_keeps_them | leaving frees parts; dropping out and rejoining by name keeps them |
| a_part_for_an_unknown_character_is_ignored | assign with an unknown id |
| tests/contract/core_player.rs: the_cast_comes_from_the_host | the player's view holds the roles |
| codec-json: lobby_state_carries_the_cast_and_reads_old_messages | JSON shape; an old message without roles still reads |
| tests/ui/cast.test.tsx | cast sent to the host session; Played by options and picking; footer count; alone shows You; the player's parts and the no-part text |
