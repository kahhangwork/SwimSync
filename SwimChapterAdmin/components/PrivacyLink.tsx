import { PRIVACY_URL } from "@/lib/guides";

export function PrivacyLink() {
  return (
    <p className="text-center text-body-secondary text-ink-secondary">
      Read our{" "}
      <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="text-primary underline">
        privacy policy
      </a>
    </p>
  );
}
