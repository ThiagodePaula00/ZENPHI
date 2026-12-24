"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type PixQrCodeProps = {
  code: string;
};

/**
 * Draws the Pix copia e cola string as a QR code image. The QR is built in the
 * browser from the code, so it works for the simulated provider too.
 */
export default function PixQrCode({ code }: PixQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    import("qrcode")
      .then((imported) => {
        const lib: typeof import("qrcode") =
          (imported as { default?: typeof import("qrcode") }).default ?? imported;

        return lib.toDataURL(code, {
          width: 240,
          margin: 1,
          errorCorrectionLevel: "M",
        });
      })
      .then((url) => {
        if (cancelled) return;
        setDataUrl(url);
        setFailed(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [code]);

  if (failed) return null;

  return (
    <div className="flex justify-center">
      {dataUrl ? (
        <Image
          className="size-55 rounded-sm border border-border bg-white p-2"
          src={dataUrl}
          alt="QR code Pix para pagamento"
          width={240}
          height={240}
          unoptimized
        />
      ) : (
        <div
          className="size-55 animate-pulse rounded-sm border border-border bg-foreground/5"
          role="img"
          aria-label="Gerando QR code Pix"
        />
      )}
    </div>
  );
}
