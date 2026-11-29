// The maker's signature in the sky: type the secret anywhere (outside a text box) and lanterns rise off the Dal,
// gather into the maker's portrait and name above the lake, and the camera flies up to meet them.
// See src/modes/easterEgg.js.
export const CREATOR = {
  secret: 'furkan', // what to type (letters only, any case)
  name: 'Furkan',
  tagline: 'made this Srinagar, lantern by lantern',
  // the portrait, served from public/ (save the picture as public/creator/photo.jpg). Until it's there,
  // or if it fails to load, a monogram is drawn instead, so nothing breaks.
  photo: 'creator/photo.jpg',
  // which part of the photo fills the circle: its centre (0–1 across, 0–1 down) and how far to zoom in
  photoCrop: { x: 0.48, y: 0.33, zoom: 1.38 },
  links: [
    { kind: 'linkedin', label: 'LinkedIn', handle: 'in/furqanulaalam', url: 'https://www.linkedin.com/in/furqanulaalam/' },
    { kind: 'x', label: 'X', handle: '@furqanulaalam', url: 'https://x.com/furqanulaalam' },
  ],
};
