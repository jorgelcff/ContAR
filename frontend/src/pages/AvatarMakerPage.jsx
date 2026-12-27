import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import CharacterMaker from '../components/maker/CharacterMaker';

/** The maker by itself (/teste/avatar), without an account. In the editor it opens over the scene. */
export default function AvatarMakerPage() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh flex-col bg-gray-950 text-white">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 p-4">
        <h1 className="text-base font-semibold">{t('amTitle')}</h1>
        <CharacterMaker />
      </main>
    </div>
  );
}
