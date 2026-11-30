/**
 * Olivia's Christmas list. Same shape as Joshua's in wishlist.js — see the
 * comment there for what each field means.
 *
 * Item ids only need to be unique within this list, and a photo for an item
 * goes in public/media/wishlist/olivia/<id>.webp. An empty `groups` array
 * shows a "list on its way" panel instead of the manifest.
 */
export const olivia = {
  slug: 'olivia',
  name: 'Olivia',
  // Keeps her claims in their own bucket, apart from Joshua's, even if a
  // family somehow picked the same code for both lists.
  scope: 'olivia',
  media: 'media/wishlist/olivia',
  groups: [],
}
