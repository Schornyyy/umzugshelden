import { Button } from "@/components/ui/button";
import React from "react";
import Link from "next/link";
import Image from "next/image";
import ContactForm from "@/components/ContactForm";
import ReviewCarousel from "@/components/reviews/ReviewCarousel";
import ServiceSchema from "@/components/ServiceSchema";
import FAQBlock from "@/components/utils/FAQBlock";
import type { ReviewSettings } from "@/lib/reviewSettings";
import {
  getPublicGoogleRating,
  getPublicReviewSettings,
} from "@/lib/reviewSettingsServer";
import type { FAQType } from "@/types/utils/FAQType";
import { slugify } from "@/utils/slugify";
import { CORE_SERVICE_CITIES } from "@/lib/businessProfile";
import { cityServiceSearchPhrase } from "@/lib/cityServiceSeo";

const TITLE = "Umzugshelden | Umzug & Entrümpelung im Kreis Olpe";
const DESCRIPTION =
  "Umzugshelden aus Drolshagen: Umzüge, Entrümpelung, Seniorenumzug, Möbelmontage und Anstricharbeiten im Kreis Olpe und Umgebung. Jetzt kostenloses Angebot anfordern!";

export const revalidate = 3600;

export async function generateMetadata() {
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/" },
    openGraph: {
      title: TITLE,
      description: DESCRIPTION,
      url: "https://www.umzugshelden.io",
      siteName: "Umzugshelden",
      locale: "de_DE",
      type: "website",
      images: [
        {
          url: "/images/Umzugsunternhemen_olpe.png",
          width: 1200,
          height: 630,
          alt: "Umzugshelden Umzugswagen im Kreis Olpe",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: TITLE,
      description: DESCRIPTION,
      images: ["/images/Umzugsunternhemen_olpe.png"],
    },
  };
}

async function loadReviewSettings(): Promise<ReviewSettings | undefined> {
  try {
    return await getPublicReviewSettings();
  } catch (error) {
    // Ohne Bewertungen ausliefern; das Karussell lädt sie dann im Browser nach.
    console.error("Bewertungen für die Startseite nicht verfügbar:", error);
    return undefined;
  }
}

const page = async () => {
  const reviewSettings = await loadReviewSettings();
  const googleRating = await getPublicGoogleRating(reviewSettings);
  return (
    <>
      <ServiceSchema
        name='Umzugshelden – Umzugsunternehmen im Kreis Olpe'
        serviceType='Umzugsservice'
        description={DESCRIPTION}
        path='/'
        region='Kreis Olpe'
        image='/images/Umzugsunternhemen_olpe.png'
        imageAlt='Umzugshelden Umzugswagen im Kreis Olpe'
        alternateNames={["Umzugshelden Drolshagen", "Umzugshelden Olpe"]}
        offers={services.map((service) => service.title)}
        faqs={faqs}
      />
      <div className='flex flex-col'>
        <Hero />
        <WhyUsSection />
        <ServicesSection />
        <ProcessSection />
        <TipsSection />
        <AboutSection />
        <RegionSection />
        <ReviewCarousel
          initialReviews={reviewSettings?.reviews}
          googleRating={googleRating}
        />
        <section className='bg-white py-20'>
          <div className='container mx-auto max-w-4xl px-4'>
            <FAQBlock faqs={faqs} title='Häufige Fragen zu den Umzugshelden' headingLevel={2} renderSchema={false} />
          </div>
        </section>
        <CTASection />
      </div>
    </>
  );
};

export default page;

/* ─────────────────────────── HERO ─────────────────────────── */
const Hero = () => {
  return (
    <section
      id='anfrage'
      className='relative min-h-[600px] flex items-center'
      style={{
        backgroundImage: "url('/images/Umzugsunternehmen_Olpe.png')",
        backgroundRepeat: "no-repeat",
        backgroundPosition: "center",
        backgroundSize: "cover",
      }}>
      {/* Dark overlay */}
      <div className='absolute inset-0 bg-navy/80' />

      <div className='relative z-10 container mx-auto px-4 py-20'>
        <div className='grid grid-cols-1 lg:grid-cols-2 gap-12 items-center'>
          {/* Left: Request form card */}
          <div className='bg-[#0b1f3a] rounded-xl p-8 shadow-2xl border border-white/10'>
            <h2 className='font-sans font-semibold text-white text-xl mb-4'>
              Jetzt kostenlose Anfrage stellen!
            </h2>
            <p className='font-body text-gray-400 text-sm mb-6'>
              Wir rufen Sie innerhalb der nächsten 24 Stunden an und besprechen
              gemeinsam Ihren Umzug.
            </p>
            <ContactForm dark />
          </div>

          {/* Right: Heading + CTA */}
          <div className='flex flex-col gap-6'>
            <h1 className='font-sans font-bold text-4xl md:text-5xl lg:text-6xl text-primary leading-tight'>
              Umzugshelden – Ihr Umzugsunternehmen im Kreis Olpe &amp; Umgebung
            </h1>
            <p className='font-body text-gray-200 text-lg leading-relaxed'>
              Die Umzugshelden aus Drolshagen übernehmen Ihren Wohnungsumzug,
              Firmenumzug, Seniorenumzug oder Ihre Entrümpelung – alles aus
              einer Hand. Mit erfahrenem Team, modernem Fuhrpark und fairen
              Preisen sind wir Ihr starker Partner im Kreis Olpe.
            </p>
            <p className='font-body text-gray-300'>
              Vertrauen Sie auf Umzugshelden: Hunderte erfolgreiche Umzüge,
              glückliche Kunden und ein Service, der sich wirklich um Sie
              kümmert.
            </p>
            <Link href='/#anfrage' className='w-full md:w-auto'>
              <Button className='font-sans bg-primary hover:bg-primary/90 text-white px-8 py-4 rounded text-base font-semibold w-full md:w-auto'>
                Kostenloses Angebot anfordern!
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};

/* ─────────────────────────── WHY US ─────────────────────────── */
const WhyUsSection = () => {
  return (
    <section className='py-24 bg-white' id='einsatzgebiet'>
      <div className='container mx-auto px-4'>
        <div className='grid grid-cols-1 md:grid-cols-2 gap-16 items-start'>
          <div>
            <h2 className='font-sans font-bold text-4xl md:text-5xl text-navy leading-tight'>
              Ihr Umzugsunternehmen für stressfreie Umzüge im Kreis Olpe und
              Umgebung
            </h2>
          </div>
          <div className='pt-2'>
            <p className='font-body text-gray-600 text-lg leading-relaxed'>
              Bei den Umzugshelden, Ihrer Umzugsfirma aus Drolshagen, stehen Sie im Mittelpunkt. Wir bieten Ihnen ein
              umfassendes Umzugspaket – von der sorgfältigen Planung über den
              professionellen Transport bis hin zum Aufbau in Ihrem neuen
              Zuhause. Unser eingespieltes Team sorgt dafür, dass Ihr Umzug
              reibungslos verläuft – pünktlich, sicher und zu einem fairen
              Preis.
            </p>
            <p className='font-body text-gray-600 text-lg leading-relaxed mt-4'>
              Vertrauen Sie einem erfahrenen Team: Wir behandeln Ihr Eigentum
              wie unseres – mit Sorgfalt, Respekt und echtem Engagement.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

/* ─────────────────────────── SERVICES ─────────────────────────── */
const services = [
  {
    number: "01",
    title: "Umzugsservice",
    description:
      "Von der ersten Beratung bis zum letzten Karton – wir planen und führen Ihren Umzug im Kreis Olpe und Umgebung professionell durch.",
    href: "/umzugsservice",
  },
  {
    number: "02",
    title: "Anstricharbeiten",
    description:
      "Wände streichen, Decken renovieren, Schönheitsreparaturen – wir bereiten Ihre Wohnung optimal und termingerecht für die Übergabe vor.",
    href: "/anstricharbeiten",
  },
  {
    number: "04",
    title: "Entrümpelung & Haushaltsauflösung",
    description:
      "Keller, Dachboden oder ganze Wohnung – die Umzugshelden räumen besenrein, trennen fachgerecht und entsorgen umweltgerecht.",
    href: "/entrümpelung",
  },
  {
    number: "05",
    title: "Seniorenumzug",
    description:
      "Mit Ruhe und Geduld begleiten wir ältere Menschen beim Umzug – vom Aussortieren über den Transport bis zum Einräumen.",
    href: "/senior-umzug",
  },
  {
    number: "03",
    title: "Möbel Ab- & Aufbau",
    description:
      "IKEA, Einbauküche oder Schrankwand – wir demontieren und montieren Ihre Möbel schnell, sorgfältig und ohne Kratzer.",
    href: "/moebel-service",
  },
];

const ServicesSection = () => {
  return (
    <section className='py-20 bg-gray-50' id='services'>
      <div className='container mx-auto px-4'>
        <div className='flex justify-end mb-12'>
          <div className='w-full md:w-1/2 text-right'>
            <h2 className='font-sans font-bold text-3xl md:text-4xl text-navy'>
              Die Leistungen der Umzugshelden
            </h2>
          </div>
        </div>
        <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8'>
          {[...services].sort((left, right) => left.number.localeCompare(right.number)).map((s) => (
            <div
              key={s.number}
              className='bg-white rounded-xl p-8 shadow-sm border border-gray-100 flex flex-col gap-3 hover:shadow-md transition-shadow'>
              <span className='font-sans font-black text-8xl text-gray-100 leading-none select-none'>
                {s.number}
              </span>
              <h3 className='font-sans font-semibold text-xl text-navy'>
                {s.title}
              </h3>
              <p className='font-body text-gray-600 text-sm leading-relaxed flex-grow'>
                {s.description}
              </p>
              <Link
                href={s.href}
                className='font-sans text-primary text-sm font-medium hover:underline'>
                Mehr ansehen »
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

/* ─────────────────────────── ABOUT / STATS ─────────────────────────── */
const stats = [
  { value: "100+", label: "Erfolgreiche Umzüge" },
  { value: "24 H", label: "Schnelle Umzüge" },
  { value: "Günstig", label: "Günstige Preisgestaltung" },
];

const AboutSection = () => {
  return (
    <section className='py-20 bg-navy'>
      <div className='container mx-auto px-4'>
        <div className='grid grid-cols-1 lg:grid-cols-2 gap-16 items-center'>
          {/* Image */}
          <div className='rounded-xl overflow-hidden shadow-2xl'>
            <Image
              src='/images/Umzugsunternhemen_olpe.png'
              alt='Umzugshelden Fahrzeug'
              width={700}
              height={500}
              className='w-full object-cover'
            />
          </div>

          {/* Text + stats */}
          <div className='flex flex-col gap-6'>
            <h2 className='font-sans font-bold text-3xl md:text-4xl text-white leading-snug'>
              Zuverlässig, schnell und mit fairen Preisen an Ihrer Seite
            </h2>
            <p className='font-body text-gray-300 leading-relaxed'>
              Als Umzugshelden sind wir seit Jahren erfolgreich in der
              Umzugsbranche tätig. Unser erfahrenes Team sorgt dafür, dass jeder
              Umzug – ob groß oder klein – reibungslos und stressfrei verläuft.
              Wir behandeln Ihr Eigentum wie unseres.
            </p>

            {/* Stats */}
            <div className='grid grid-cols-3 gap-4 mt-4'>
              {stats.map((stat) => (
                <div
                  key={stat.value}
                  className='flex flex-col items-center gap-1 text-center'>
                  <span className='font-sans font-bold text-2xl md:text-3xl text-primary'>
                    {stat.value}
                  </span>
                  <span className='font-body text-gray-300 text-xs'>
                    {stat.label}
                  </span>
                </div>
              ))}
            </div>

            <Link href='/#anfrage' className='mt-2'>
              <Button className='font-sans bg-primary hover:bg-primary/90 text-white px-8 py-3 rounded font-semibold'>
                Kostenloses Angebot anfordern!
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};

/* ─────────────────────────── ABLAUF ─────────────────────────── */
const steps = [
  {
    title: "Kostenlose Anfrage",
    text: "Sie schildern uns Ihr Vorhaben über das Formular oder telefonisch – unverbindlich und kostenlos.",
  },
  {
    title: "Beratung & Angebot",
    text: "Wir melden uns bei Ihnen, klären Umfang, Termin und Besonderheiten und erstellen Ihnen ein transparentes Angebot.",
  },
  {
    title: "Durchführung",
    text: "Am vereinbarten Tag packt das Team der Umzugshelden an: sorgfältig verpacken, sicher transportieren, Möbel aufbauen.",
  },
  {
    title: "Übergabe",
    text: "Auf Wunsch streichen wir die alte Wohnung, entsorgen Übriggebliebenes und übergeben besenrein.",
  },
];

const ProcessSection = () => (
  <section className='bg-white py-20' id='ablauf'>
    <div className='container mx-auto px-4'>
      <h2 className='max-w-3xl font-sans text-3xl font-bold text-navy md:text-4xl'>
        So läuft Ihr Umzug mit den Umzugshelden
      </h2>
      <ol className='mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4'>
        {steps.map((step, index) => (
          <li key={step.title} className='rounded-xl border border-gray-100 bg-gray-50 p-6'>
            <span className='font-sans text-sm font-semibold text-primary'>Schritt {index + 1}</span>
            <h3 className='mt-2 font-sans text-lg font-semibold text-navy'>{step.title}</h3>
            <p className='mt-2 font-body text-sm leading-relaxed text-gray-600'>{step.text}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

/* ─────────────────────────── TIPPS ─────────────────────────── */
const tips = [
  {
    title: "Früh planen",
    text: "Fragen Sie Ihre Umzugsfirma möglichst früh an – besonders zum Monatsende und in den Sommermonaten sind Termine gefragt.",
  },
  {
    title: "Halteverbotszone klären",
    text: "Ist vor dem Haus wenig Platz, lässt sich bei der Stadt oder Gemeinde eine Halteverbotszone für den Umzugstag beantragen. Das verkürzt Tragewege und spart Zeit.",
  },
  {
    title: "Vorher aussortieren",
    text: "Was nicht mehr gebraucht wird, muss nicht mit. Eine Entrümpelung vor dem Umzug senkt das Volumen – und damit oft auch die Kosten.",
  },
  {
    title: "Kartons richtig packen",
    text: "Schweres in kleine Kartons, Leichtes in große, alles mit Raum und Inhalt beschriften. So geht das Einräumen in der neuen Wohnung schneller.",
  },
  {
    title: "Übergabe vorbereiten",
    text: "Prüfen Sie Ihren Mietvertrag auf Schönheitsreparaturen. Anstricharbeiten und Löcher in den Wänden lassen sich gut direkt mit dem Umzug erledigen.",
  },
  {
    title: "Wichtige Unterlagen griffbereit",
    text: "Ausweise, Verträge, Schlüssel und Medikamente gehören in eine eigene Tasche, die Sie selbst transportieren.",
  },
];

const TipsSection = () => (
  <section className='bg-gray-50 py-20' id='tipps'>
    <div className='container mx-auto px-4'>
      <div className='grid grid-cols-1 gap-12 lg:grid-cols-3'>
        <div>
          <h2 className='font-sans text-3xl font-bold text-navy md:text-4xl'>
            Das richtige Umzugsunternehmen finden – und gut vorbereitet sein
          </h2>
          <p className='mt-4 font-body leading-relaxed text-gray-600'>
            Ein gutes Umzugsunternehmen erkennen Sie an einer persönlichen
            Beratung, einem nachvollziehbaren Angebot und festen Ansprechpartnern.
            Als Umzugsfirma aus dem Kreis Olpe kennen die Umzugshelden die Wege,
            Treppenhäuser und Gegebenheiten in der Region. Mit diesen Tipps wird
            Ihr Umzug noch entspannter.
          </p>
        </div>
        <ul className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-2'>
          {tips.map((tip) => (
            <li key={tip.title} className='rounded-xl bg-white p-6 shadow-sm ring-1 ring-gray-100'>
              <h3 className='font-sans text-lg font-semibold text-navy'>{tip.title}</h3>
              <p className='mt-2 font-body text-sm leading-relaxed text-gray-600'>{tip.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
);

/* ─────────────────────────── EINSATZGEBIET ─────────────────────────── */

const RegionSection = () => (
  <section className='bg-gray-50 py-20' id='region'>
    <div className='container mx-auto grid grid-cols-1 gap-12 px-4 lg:grid-cols-2'>
      <div>
        <h2 className='font-sans text-3xl font-bold text-navy md:text-4xl'>
          Die Umzugshelden in Ihrer Region
        </h2>
        <p className='mt-4 font-body text-lg leading-relaxed text-gray-600'>
          Unser Firmensitz liegt in Drolshagen im Kreis Olpe. Von hier aus sind
          die Umzugshelden im gesamten Kreis Olpe, im Märkischen Kreis und im
          Siegerland im Einsatz – für Umzüge innerhalb der Region ebenso wie für
          Umzüge in andere Städte.
        </p>
        <address className='mt-6 not-italic font-body text-gray-700'>
          <strong className='font-sans text-navy'>Umzugshelden</strong>
          <br />
          In der Trift 1, 57489 Drolshagen
          <br />
          Telefon:{" "}
          <a href='tel:+4915168567708' className='text-primary hover:underline'>
            +49 151 68567708
          </a>
          <br />
          E-Mail:{" "}
          <a href='mailto:info@umzugshelden.io' className='text-primary hover:underline'>
            info@umzugshelden.io
          </a>
        </address>
      </div>
      <div>
        <h3 className='font-sans text-xl font-semibold text-navy'>Umzugshelden vor Ort in</h3>
        <ul className='mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2'>
          {CORE_SERVICE_CITIES.map((city) => (
            <li key={city} className='rounded-lg border border-gray-200 bg-white px-4 py-3'>
              <Link
                href={`/stadt/${slugify(city)}`}
                className='font-sans text-sm font-semibold text-navy hover:text-primary'>
                {city}
              </Link>
              <span className='mt-1 flex flex-col font-body text-sm'>
                <Link href={`/stadt/${slugify(city)}/umzugsservice`} className='text-primary hover:underline'>
                  {cityServiceSearchPhrase("umzugsservice", city)}
                </Link>
                <Link href={`/stadt/${slugify(city)}/entruempelung`} className='text-primary hover:underline'>
                  {cityServiceSearchPhrase("entruempelung", city)}
                </Link>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
);

/* ─────────────────────────── FAQ ─────────────────────────── */
const faqs: FAQType[] = [
  {
    question: "Wer sind die Umzugshelden?",
    answer:
      "Die Umzugshelden sind ein regionales Umzugs- und Renovierungsunternehmen mit Sitz in Drolshagen im Kreis Olpe. Inhaber ist Muhammed Ali Güngör.",
  },
  {
    question: "Welche Leistungen bieten die Umzugshelden an?",
    answer:
      "Umzüge für Privat- und Geschäftskunden, Seniorenumzüge, Entrümpelungen und Haushaltsauflösungen, Möbelabbau und -aufbau sowie Anstricharbeiten für die Wohnungsübergabe.",
  },
  {
    question: "In welchen Orten sind die Umzugshelden im Einsatz?",
    answer:
      "Im gesamten Kreis Olpe – unter anderem in Olpe, Drolshagen, Attendorn, Lennestadt, Wenden, Finnentrop und Kirchhundem – sowie in angrenzenden Städten im Märkischen Kreis und im Siegerland.",
  },
  {
    question: "Was kostet ein Umzug mit den Umzugshelden?",
    answer:
      "Der Preis hängt von Umfang, Entfernung, Etagen und Zusatzleistungen ab. Nach Ihrer Anfrage erhalten Sie ein kostenloses und unverbindliches Angebot.",
  },
  {
    question: "Wie erreiche ich die Umzugshelden?",
    answer:
      "Über das Anfrageformular auf dieser Seite, telefonisch unter +49 151 68567708 oder per E-Mail an info@umzugshelden.io.",
  },
  {
    question: "Kann ich Umzug, Entrümpelung und Streichen zusammen buchen?",
    answer:
      "Ja. Die Umzugshelden übernehmen auf Wunsch alles aus einer Hand: Umzug, Möbelmontage, Entrümpelung der alten Wohnung und Anstricharbeiten für die Übergabe.",
  },
];

/* ─────────────────────────── CTA ─────────────────────────── */
const CTASection = () => {
  return (
    <section className='py-20 bg-navy'>
      <div className='container mx-auto px-4 flex flex-col items-center gap-6 text-center'>
        <h2 className='font-sans font-bold text-3xl md:text-4xl text-white max-w-2xl leading-snug'>
          Bereit für einen stressfreien Umzug mit den Umzugshelden?
        </h2>
        <p className='font-body text-gray-300 max-w-xl'>
          Fordern Sie jetzt Ihr kostenloses und unverbindliches Angebot an – wir
          melden uns innerhalb von 24 Stunden bei Ihnen.
        </p>
        <Link href='/#anfrage'>
          <Button className='font-sans bg-primary hover:bg-primary/90 text-white px-10 py-4 rounded text-base font-semibold'>
            Kostenloses Angebot anfordern!
          </Button>
        </Link>
      </div>
    </section>
  );
};
