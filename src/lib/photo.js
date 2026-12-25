// Asks the picture server for a small copy in a light format. The original can
// be six times bigger, which a weak connection feels on every page of the menu.
export const photoUrl = (src, width = 400) =>
  String(src || "").replace(/^(https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/)(?=(?:v\d+\/)?karikku\/)/, `$1c_limit,w_${width},f_auto,q_auto/`);
