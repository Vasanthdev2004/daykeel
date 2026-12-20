"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, ScanLine, ShieldCheck } from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { Input } from "@/shell/components/ui/input";
import { Spinner } from "@/shell/components/ui/spinner";
import { localDay } from "@/lib/agent-actions";
import {
  accountValue,
  amountText,
  formatAmount,
  parseAmount,
} from "@/lib/currencies";
import {
  drawReceipt,
  readReceipt,
  receiptDetails,
  type ReceiptPrice,
} from "@/lib/receipt-scan";
import { dateSchema } from "@/lib/transactions";
import { CurrencyPicker } from "./currency-picker";
import { useWork } from "./context";

// A fictional receipt runs through the very same pixel reader as an upload.
function drawSample(canvas: HTMLCanvasElement) {
  canvas.width = 720;
  canvas.height = 480;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("No canvas");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 720, 480);
  ctx.fillStyle = "#111";
  ctx.font = "bold 46px Arial";
  ctx.fillText("Northlight Photo", 50, 82);
  ctx.font = "32px Arial";
  ctx.fillText("Sample receipt", 50, 140);
  ctx.fillText("Portrait lens", 50, 230);
  ctx.fillText("$229.95", 490, 230);
  ctx.fillText("Sales tax", 50, 290);
  ctx.fillText("$20.00", 490, 290);
  ctx.font = "bold 40px Arial";
  ctx.fillText("TOTAL", 50, 406);
  ctx.fillText("$249.95", 490, 406);
}

type Purchase = { name: string; amount: bigint; date: string };

export function SnapPlan({ onUse }: { onUse: (item: Purchase) => void }) {
  const { l } = useWork();
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const task = useRef<AbortController | null>(null);
  const [review, setReview] = useState<ReturnType<typeof receiptDetails>>();
  const [image, setImage] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const busy = progress !== null;

  useEffect(() => () => task.current?.abort(), []);

  function reset() {
    task.current?.abort();
    if (preview.current) preview.current.width = 0;
    setImage(false);
    setReview(undefined);
    setError("");
    setProgress(null);
  }

  async function scan(source: File | "sample") {
    reset();
    if (
      source !== "sample" &&
      (source.size > 12 * 1024 * 1024 ||
        !/^image\/(jpeg|png|webp|heic|heif|avif)$/.test(source.type))
    ) {
      setError("Choose a photo or screenshot up to 12 MB. Try a JPEG or PNG.");
      return;
    }
    const canvas = preview.current!;
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    setProgress(0);
    const timeout = window.setTimeout(() => {
      controller.abort();
      setProgress(null);
      setError(
        "Reading took too long. Try cropping around the total or enter the price manually.",
      );
    }, 45_000);
    signal.addEventListener("abort", () => clearTimeout(timeout), {
      once: true,
    });
    try {
      if (source === "sample") drawSample(canvas);
      else await drawReceipt(source, canvas, signal);
      if (signal.aborted) return;
      setImage(true);
      const text = await readReceipt(canvas, signal, setProgress);
      if (!signal.aborted)
        setReview(
          receiptDetails(text, source === "sample" ? "USD" : l.accountCurrency),
        );
    } catch {
      if (!signal.aborted)
        setError(
          "Couldn’t read this image. Try a clear JPEG or PNG, or enter the price manually.",
        );
    } finally {
      clearTimeout(timeout);
      if (!signal.aborted) setProgress(null);
    }
  }

  function selected(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (file) void scan(file);
  }

  return (
    <div className="space-y-4" data-snap-plan="">
      <input
        hidden
        type="file"
        ref={picker}
        data-snap-file=""
        aria-label="Receipt or screenshot"
        accept="image/*"
        onChange={(event) => selected(event.currentTarget)}
      />
      <input
        hidden
        type="file"
        ref={camera}
        data-snap-camera=""
        aria-label="Receipt camera"
        accept="image/*"
        capture="environment"
        onChange={(event) => selected(event.currentTarget)}
      />

      <div
        className={
          image && review
            ? "grid items-start gap-4 @xl:grid-cols-2"
            : "space-y-4"
        }
      >
        <div
          hidden={!image}
          className="rounded-2xl border border-border/80 bg-muted/40 p-3"
        >
          <canvas
            ref={preview}
            role="img"
            aria-label="Image being checked"
            className="mx-auto h-auto max-h-40 w-auto max-w-full object-contain @xl:max-h-96"
          />
        </div>
        {review ? (
          <Review
            result={review}
            scanned={image}
            onCancel={reset}
            onUse={onUse}
          />
        ) : busy ? (
          <div className="space-y-3">
            <div role="status" className="flex items-center gap-2 text-sm">
              <Spinner aria-hidden size="md" />
              {progress
                ? "Reading the price… " + progress + "%"
                : "Preparing the scanner…"}
            </div>
            <Button variant="outline" size="sm-touch" onClick={reset}>
              Cancel scan
            </Button>
          </div>
        ) : (
          <div
            className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-input bg-card/70 px-3 py-7 text-center sm:py-10"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file) void scan(file);
            }}
          >
            <ScanLine
              aria-hidden
              className="size-9 text-muted-foreground"
              strokeWidth={1.5}
            />
            <div className="space-y-1">
              <h3 className="text-lg font-semibold tracking-tight">
                Check a receipt or screenshot
              </h3>
              <p className="text-sm text-balance text-muted-foreground">
                <span className="hidden md:pointer-fine:inline">
                  Drop a photo here or choose a file.{" "}
                </span>
                <span className="md:pointer-fine:hidden">
                  Keep the price in focus.{" "}
                </span>
                One image up to 12&nbsp;MB.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 max-sm:w-full">
              <Button
                size="sm-touch"
                variant="outline"
                className="flex-1 text-sm md:pointer-fine:hidden"
                onClick={() => camera.current?.click()}
              >
                <Camera aria-hidden /> Take photo
              </Button>
              <Button
                size="sm-touch"
                className="text-sm max-sm:flex-1 md:pointer-fine:h-10 md:pointer-fine:px-5"
                onClick={() => picker.current?.click()}
              >
                <ImagePlus aria-hidden /> Choose image
              </Button>
            </div>
            <div className="flex flex-wrap justify-center gap-x-3 *:text-sm">
              <Button
                size="sm-touch"
                variant="link"
                onClick={() => void scan("sample")}
              >
                Try sample receipt
              </Button>
              <Button
                size="sm-touch"
                variant="link"
                onClick={() => {
                  reset();
                  setReview(receiptDetails("", l.accountCurrency));
                }}
              >
                Enter manually
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive-foreground">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck aria-hidden className="size-4 shrink-0" />
        Daykeel reads English text on this device. Only the details you approve
        are saved to your plan.
      </p>
    </div>
  );
}

function Review({
  result,
  scanned,
  onCancel,
  onUse,
}: {
  result: ReturnType<typeof receiptDetails>;
  scanned: boolean;
  onCancel: () => void;
  onUse: (item: Purchase) => void;
}) {
  const { l } = useWork();
  const account = l.accountCurrency;
  const sample = l.space !== "Personal";
  const [name, setName] = useState(result.name || "Purchase");
  const [currency, setCurrency] = useState(result.price?.currency ?? account);
  const [price, setPrice] = useState(
    result.price ? amountText(result.price.amount, result.price.currency) : "",
  );
  const [rate, setRate] = useState("");
  const [date, setDate] = useState(() => (sample ? "2027-03-08" : localDay()));
  const min = sample ? "2027-03-01" : "1900-01-01";
  const max = sample ? "2027-03-31" : "2199-12-31";

  function choose(code: string, candidate?: ReceiptPrice) {
    setCurrency(code);
    setRate("");
    if (candidate) setPrice(amountText(candidate.amount, code));
  }
  const native = parseAmount(price.trim().replace(",", "."), currency);
  const amount =
    native && native > 0n
      ? accountValue(native, currency, account, rate.trim())
      : null;
  const issue = !name.trim()
    ? "Give the purchase a name."
    : !native || native < 0n
      ? "Enter a positive price in " +
        currency +
        " without thousands separators."
      : !amount || amount >= 10n ** 18n
        ? "Check the amount and exchange rate."
        : !dateSchema.safeParse(date).success || date < min || date > max
          ? sample
            ? "Use a date in March 2027 for this sample."
            : "Select a valid date."
          : "";
  return (
    <form
      className="min-w-0 max-w-xl space-y-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (!issue && amount) onUse({ name: name.trim(), date, amount });
      }}
    >
      <div>
        <h3 className="text-base font-medium">Review your purchase</h3>
        <p className="text-xs text-muted-foreground">
          {result.price
            ? "Check the price and currency against the image."
            : result.candidates.length
              ? "Several prices found. Choose one or type your own."
              : scanned
                ? "No clear price found. Check the image and enter the price below."
                : "Enter the details to test a purchase in your plan."}
        </p>
      </div>
      {result.candidates.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {result.candidates.map((item) => (
            <Button
              key={item.currency + item.amount}
              size="sm-touch"
              aria-pressed={
                currency === item.currency && native === item.amount
              }
              variant={
                currency === item.currency && native === item.amount
                  ? "secondary"
                  : "outline"
              }
              className="tabular-nums aria-pressed:border-foreground/50"
              onClick={() => choose(item.currency, item)}
            >
              {formatAmount(item.amount, item.currency)}
            </Button>
          ))}
        </div>
      )}
      <label className="block space-y-1">
        Item name
        <Input
          autoComplete="off"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="flex items-end gap-2">
        <label className="block min-w-0 flex-1 space-y-1">
          Price
          <Input
            autoComplete="off"
            inputMode="decimal"
            maxLength={24}
            placeholder="0"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </label>
        <div className="space-y-1">
          <p>Currency</p>
          <CurrencyPicker value={currency} onChange={(code) => choose(code)} />
        </div>
      </div>
      {currency !== account && (
        <label className="block space-y-1">
          {account} per {currency}
          <Input
            autoComplete="off"
            inputMode="decimal"
            maxLength={18}
            placeholder="Enter rate"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
          />
        </label>
      )}
      <label className="block space-y-1">
        Purchase date
        <Input
          nativeInput
          type="date"
          value={date}
          min={min}
          max={max}
          onChange={(event) => setDate(event.target.value)}
        />
      </label>
      <p role="status" className="text-xs text-muted-foreground">
        {issue ||
          (amount &&
            formatAmount(amount, account) +
              " in this plan. Checking won’t add a transaction.")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          className="max-sm:flex-1 sm:h-9"
          size="sm-touch"
          disabled={!!issue}
        >
          Check affordability
        </Button>
        <Button variant="ghost" size="sm-touch" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
