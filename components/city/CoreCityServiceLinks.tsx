import Link from "next/link";
import { MapPinIcon } from "lucide-react";
import { CORE_SERVICE_CITIES } from "@/lib/businessProfile";
import { cityServiceSearchPhrase, type CityServiceKey } from "@/lib/cityServiceSeo";
import { slugify } from "@/utils/slugify";

/**
 * Links von einer Leistungsseite zu derselben Leistung in den Orten des
 * Kerngebiets – mit dem Suchbegriff als Linktext (z. B. „Entrümpelung Olpe“).
 */
export default function CoreCityServiceLinks({
  serviceKey,
  heading,
  intro,
}: {
  serviceKey: CityServiceKey;
  heading: string;
  intro?: string;
}) {
  return (
    <section className='bg-gray-50 py-16'>
      <div className='container mx-auto max-w-6xl px-4'>
        <h2 className='font-sans text-3xl font-bold text-navy'>{heading}</h2>
        {intro && <p className='mt-3 max-w-3xl font-body text-gray-600'>{intro}</p>}
        <ul className='mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          {CORE_SERVICE_CITIES.map((city) => (
            <li key={city}>
              <Link
                href={`/stadt/${slugify(city)}/${serviceKey}`}
                className='flex items-center gap-2 rounded border border-gray-100 bg-white p-4 font-sans font-semibold text-navy shadow-sm transition-all hover:border-primary/40 hover:text-primary hover:shadow-md'>
                <MapPinIcon className='shrink-0 text-primary' size={18} />
                {cityServiceSearchPhrase(serviceKey, city)}
              </Link>
            </li>
          ))}
        </ul>
        <p className='mt-6 font-body text-sm text-gray-600'>
          Weitere Orte finden Sie in der{" "}
          <Link href='/stadt' className='font-semibold text-primary hover:underline'>
            Übersicht aller Städte
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
