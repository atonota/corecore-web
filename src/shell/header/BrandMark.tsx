import { brandAssetUrl, getBrand } from '@/brand/ready';

/**
 * The brand logo (AJA-4625). The logo is shown only as an image file from the brand folder; it is
 * never inlined as code. Without a logo file the first letter of the app name is shown.
 * With a dark theme logo, CSS shows one of the two images (`[data-theme]`).
 */
export function BrandMark() {
  const brand = getBrand();
  const base = import.meta.env.BASE_URL;
  if (!brand.files.logo) {
    return (
      <span className="shell-logo" aria-hidden="true" translate="no">
        {Array.from(brand.appName)[0]?.toLocaleUpperCase()}
      </span>
    );
  }
  return (
    <span className="shell-logo shell-logo-image" aria-hidden="true">
      <img
        className="shell-logo-light"
        src={brandAssetUrl(base, brand.files.logo)}
        alt=""
        data-has-dark={brand.files.logoDark ? 'true' : undefined}
      />
      {brand.files.logoDark ? (
        <img className="shell-logo-dark" src={brandAssetUrl(base, brand.files.logoDark)} alt="" />
      ) : null}
    </span>
  );
}
