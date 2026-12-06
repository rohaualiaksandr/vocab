export const ARCHIVE_README = `English vocabulary
Format version: 1

library.json — folders and decks
decks/<id>/deck.json — deck name and its folder
decks/<id>/cards.json — cards
  front — English word
  back — English meaning
  image — image path, or null
  examples — example sentences, a list of strings
  status — active (in study) or inbox (draft)
  createdAt — time added, in milliseconds
decks/<id>/media/ — image files
progress.json — review dates; this file is only in a full library backup

The same id updates an existing card on import.
If progress.json is missing, review dates on this device stay as they are.
Drafts with status inbox are not included in review.
`
