import { supabase } from '../auth/supabase';
import { removePhotos, thumbOf, uploadPhoto, withThumbs } from '../lib/photo';

/**
 * Player gallery: painted renders saved from PAINT to the profile. Files live in the private
 * "gallery" bucket (one folder per player) and are shown through short-lived signed URLs.
 */
export interface GalleryPaint {
  name: string;
  brand: string;
  hex: string;
  /** Colour scheme line (zone of the miniature) — no zone: a paint of the effects (wash, drybrush…) */
  zone?: string;
  /** The paint is the closest one to a colour read from the photo ("≈") */
  near?: boolean;
}

export interface GalleryItem {
  id: string;
  title: string;
  image_path: string;
  paints: GalleryPaint[];
  created_at: string;
  /** Shown on the public profile and on battle reports (missing before the social migration) */
  is_public?: boolean;
  /** Signed URL, valid one hour */
  url?: string;
  /** 400 px thumbnail (the image itself for older items) */
  thumb?: string;
}

const BUCKET = 'gallery';

export async function listGallery(): Promise<GalleryItem[]> {
  if (!supabase) return [];
  const { data: auth } = await supabase.auth.getSession();
  const uid = auth.session?.user.id;
  if (!uid) return [];
  // Public items of other players are readable too: keep only mine.
  const { data, error } = await supabase
    .from('gallery_items')
    .select('*')
    .eq('owner_id', uid)
    .order('created_at', { ascending: false });
  if (error) throw error;
  const items = (data ?? []) as GalleryItem[];
  if (!items.length) return items;
  const { data: urls } = await supabase.storage.from(BUCKET).createSignedUrls(withThumbs(items.map((i) => i.image_path)), 3600);
  const byPath = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
  return items.map((i) => ({ ...i, url: byPath.get(i.image_path) ?? undefined, thumb: byPath.get(thumbOf(i.image_path)) ?? byPath.get(i.image_path) ?? undefined }));
}

/** Uploads the render (with its thumbnail), then records it; the files are removed again if the record fails. */
export async function addToGallery(image: ImageData, keepAlpha: boolean, title: string, paints: GalleryPaint[], isPublic = false): Promise<string> {
  if (!supabase) throw new Error('backend');
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error('signin');
  const path = await uploadPhoto(BUCKET, uid, image, { keepAlpha });
  const { data, error } = await supabase
    .from('gallery_items')
    .insert({ owner_id: uid, title: title.trim().slice(0, 80) || 'Untitled', image_path: path, paints: paints.slice(0, 40), ...(isPublic ? { is_public: true } : {}) })
    .select('id')
    .single();
  if (error) {
    await removePhotos(BUCKET, [path]);
    throw error;
  }
  return (data as { id: string }).id;
}

/** My latest gallery item saved under this title (the scheme being shared), if any. */
export async function findMyGalleryItem(title: string): Promise<{ id: string; is_public: boolean } | null> {
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getSession();
  const uid = auth.session?.user.id;
  if (!uid) return null;
  const { data } = await supabase
    .from('gallery_items')
    .select('id, is_public')
    .eq('owner_id', uid)
    .eq('title', title.trim().slice(0, 80) || 'Untitled')
    .order('created_at', { ascending: false })
    .limit(1);
  return ((data ?? [])[0] as { id: string; is_public: boolean } | undefined) ?? null;
}

export async function removeFromGallery(item: GalleryItem): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('gallery_items').delete().eq('id', item.id);
  if (error) throw error;
  await removePhotos(BUCKET, [item.image_path]);
}
