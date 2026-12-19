import { z } from "zod";

export const reviewSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1, "Bitte einen Namen eingeben.").max(150),
  review: z.string().trim().min(1, "Bitte einen Bewertungstext eingeben.").max(5000),
  rating: z.number().int().min(1).max(5),
});

/** Gesamtwertung im Google-Unternehmensprofil – wird sichtbar mit Link zum Profil gezeigt. */
export const googleRatingSchema = z.object({
  ratingValue: z.number().min(1).max(5),
  reviewCount: z.number().int().min(1).max(100000),
});

export const reviewSettingsSchema = z.object({
  reviews: z.array(reviewSchema).max(100).refine(
    (reviews) => new Set(reviews.map((review) => review.id)).size === reviews.length,
    "Bewertungen müssen eindeutige IDs haben.",
  ),
  google: googleRatingSchema.optional(),
});

export type Review = z.infer<typeof reviewSchema>;
export type GoogleRating = z.infer<typeof googleRatingSchema>;
export type ReviewSettings = z.infer<typeof reviewSettingsSchema>;

/** Stand des Google-Profils (19.12.2026), falls weder Abruf noch Admin-Wert vorliegen. */
export const DEFAULT_GOOGLE_RATING: GoogleRating = { ratingValue: 4.7, reviewCount: 10 };

export function googleRatingOf(settings: Pick<ReviewSettings, "google">): GoogleRating {
  return settings.google ?? DEFAULT_GOOGLE_RATING;
}

const ratingFormat = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** „4,7“ */
export function formatRatingValue(value: number) {
  return ratingFormat.format(value);
}

export const defaultReviewSettings: ReviewSettings = {
  reviews: [
    {
      id: "oliver",
      name: "Oliver W.",
      review:
        "In einer persönlichen Notsituation hat Herr Weiß sehr spontan seine Hilfe zugesagt und hat mir innerhalb von 15 Minuten ausgeholfen. Unaufgeregt, sehr freundlich und fair kann ich diesen Hausmeisterservice nur empfehlen und weiß, wo ich mich wieder einmal melden werde, wenn etwas (auch größeres) anliegt. Vielen Dank!",
      rating: 5,
    },
    {
      id: "ahmet",
      name: "Ahmet D.",
      review:
        "Einen besseren Service Dienstleister kenne ich echt nicht! Top Arbeit geleistet und vor allem alles sauber hinterlassen. Sehr freundlich und zuvorkommen, absolut fairer Preisleistung! Empfehlenswert…..",
      rating: 5,
    },
    {
      id: "anke",
      name: "Anke R.",
      review: "Nettes Team, dass sauber arbeitet.",
      rating: 5,
    },
  ],
};
