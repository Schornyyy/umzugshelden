import { SERVICE_RADIUS_KM } from "@/statics/Lists";
import { Separator } from "@/components/ui/separator";
import { ClockIcon, MailIcon, PhoneIcon } from "lucide-react";
import Link from "next/link";
import React from "react";
import { BUSINESS_HOURS, FOOTER_CITIES } from "@/lib/businessProfile";
import { cityServiceSearchPhrase } from "@/lib/cityServiceSeo";
import { slugify } from "@/utils/slugify";

const FOOTER_CITY_SERVICES = ["umzugsservice", "entruempelung"] as const;

const Footer = () => {
  return (
    <footer className='bg-navy py-12 flex flex-col'>
      <div className='container mx-auto flex flex-col max-md:gap-12 max-md:px-6 md:flex-row justify-between'>
        {/* Brand */}
        <div className='flex flex-col gap-4 w-full md:w-1/4'>
          <Link href='/' className='font-sans font-bold text-2xl text-primary'>
            Umzugshelden
          </Link>
          <p className='font-body text-gray-300 text-sm leading-relaxed'>
            Ihr zuverlässiger Partner für stressfreie Umzüge. Schnell, gründlich
            und günstig – im Kreis Olpe und einem {SERVICE_RADIUS_KM} km Umkreis.
          </p>
        </div>

        {/* Unternehmen */}
        <div className='flex flex-col gap-4'>
          <h4 className='font-sans font-semibold text-white text-lg'>
            Unternehmen
          </h4>
          <Separator className='bg-white/20' />
          <nav className='flex flex-col gap-2 font-body text-gray-300 text-sm'>
            <Link
              href='/impressum'
              className='hover:text-primary transition-colors'>
              Impressum
            </Link>
            <Link
              href='/datenschutz'
              className='hover:text-primary transition-colors'>
              Datenschutz
            </Link>
            <Link href='/agb' className='hover:text-primary transition-colors'>
              AGB
            </Link>
            <Link href='/blog' className='hover:text-primary transition-colors'>
              Blog
            </Link>
          </nav>
        </div>

        {/* Dienstleistungen */}
        <div className='flex flex-col gap-4'>
          <h4 className='font-sans font-semibold text-white text-lg'>
            Dienstleistungen
          </h4>
          <Separator className='bg-white/20' />
          <nav className='flex flex-col gap-2 font-body text-gray-300 text-sm'>
            <Link
              href='/umzugsservice'
              className='hover:text-primary transition-colors'>
              Umzugsservice
            </Link>
            <Link
              href='/anstricharbeiten'
              className='hover:text-primary transition-colors'>
              Anstricharbeiten
            </Link>
            <Link
              href='/moebel-service'
              className='hover:text-primary transition-colors'>
              Möbel Ab- & Aufbau
            </Link>
            <Link
              href='/senior-umzug'
              className='hover:text-primary transition-colors'>
              Seniorenumzug
            </Link>
            <Link
              href='/entrümpelung'
              className='hover:text-primary transition-colors'>
              Entrümpelung
            </Link>
          </nav>
        </div>

        {/* Infos */}
        <div className='flex flex-col gap-4'>
          <h4 className='font-sans font-semibold text-white text-lg'>Infos</h4>
          <Separator className='bg-white/20' />
          <nav className='flex flex-col gap-2 font-body text-gray-300 text-sm'>
            <Link
              href='/#services'
              className='hover:text-primary transition-colors'>
              Dienstleistungen
            </Link>
            <Link href='/projekte' className='hover:text-primary transition-colors'>
              Projekte
            </Link>
            <Link href='/faq' className='hover:text-primary transition-colors'>
              FAQ
            </Link>
            <Link
              href='/kontakt'
              className='hover:text-primary transition-colors'>
              Kontakt
            </Link>
          </nav>
        </div>

        {/* Kontakt */}
        <div className='flex flex-col gap-4'>
          <h4 className='font-sans font-semibold text-white text-lg'>
            Kontakt
          </h4>
          <Separator className='bg-white/20' />
          <div className='flex flex-col gap-3 font-body text-gray-300 text-sm'>
            <div className='flex flex-row gap-2 items-center'>
              <PhoneIcon
                className='text-primary flex-shrink-0'
                height={16}
                width={16}
              />
              <Link
                href='tel:+4915168567708'
                className='hover:text-primary transition-colors'>
                +49 151 68567708
              </Link>
            </div>
            <div className='flex flex-row gap-2 items-center'>
              <MailIcon
                className='text-primary flex-shrink-0'
                height={16}
                width={16}
              />
              <Link
                href='mailto:info@umzugshelden.io'
                className='hover:text-primary transition-colors'>
                info@umzugshelden.io
              </Link>
            </div>
            <div className='flex flex-row gap-2 items-start'>
              <ClockIcon
                className='text-primary flex-shrink-0 mt-0.5'
                width={16}
                height={16}
              />
              <div className='flex flex-col'>
                <p>Öffnungszeiten:</p>
                <p>{BUSINESS_HOURS.label}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Gebiet: Leistung + Ort als Linktext, damit die Leistungsseiten internes Gewicht bekommen */}
      <div className='container mx-auto mt-12 flex flex-col gap-4 max-md:px-6'>
        <h4 className='font-sans font-semibold text-white text-lg'>Vor Ort</h4>
        <Separator className='bg-white/20' />
        <nav className='grid grid-cols-1 gap-x-6 gap-y-2 font-body text-gray-300 text-sm sm:grid-cols-2 lg:grid-cols-4'>
          {FOOTER_CITIES.flatMap((city) =>
            FOOTER_CITY_SERVICES.map((serviceKey) => (
              <Link
                key={`${city}-${serviceKey}`}
                href={`/stadt/${slugify(city)}/${serviceKey}`}
                className='hover:text-primary transition-colors'>
                {cityServiceSearchPhrase(serviceKey, city)}
              </Link>
            )),
          )}
          <Link href='/stadt' className='hover:text-primary transition-colors'>
            Alle Orte im Einsatzgebiet
          </Link>
        </nav>
      </div>

      <Separator className='bg-white/10 my-8 container mx-auto' />

      <p className='text-center font-body text-gray-400 text-sm'>
        Copyright {new Date().getFullYear()} Designed and Developed by{" "}
        <Link
          href='https://www.gs-creatives.de/'
          target='_blank'
          className='text-primary hover:underline'>
          GS-Creatives
        </Link>
      </p>
    </footer>
  );
};

export default Footer;
