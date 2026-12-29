/**
 * Screen texts of the "Identity" page. They load with the page, not with the first load.
 * A key named after a problem (`problem.ts`) is the text of that problem. The other problems
 * use the shared module texts.
 */
import { useMemo } from 'react';

import { translate } from '@/app/locale/messages';

import { useModule } from '../context';

const en = {
  title: 'Identity',
  organization: 'Organization',
  noOrganization: 'You have no organization yet. Create one first.',
  organizationName: 'Organization name',
  createOrganization: 'Create organization',
  readOnly:
    'You do not own this organization. You can only read on this page. Only the owner sees the invitations.',
  applications: 'Applications',
  application: 'Application',
  noApplications: 'There are no applications yet.',
  addApplication: 'Add application',
  applicationName: 'Application name',
  add: 'Add',
  environment: 'Application environment',
  environmentShort: 'You cannot change the environment on this page after you add the application.',
  environmentHint: 'Choose "Test" to try things out. Choose "Live" for real users.',
  open: 'Open',
  test: 'Test',
  live: 'Live',
  applicationAdded: 'The application was added. Now add its return address.',
  applicationFound: 'The application is in the list. Open it and add its return address.',
  applicationAbsent: 'The application is not in the list. You can add it again.',
  back: 'Back to applications',
  clientId: 'Client ID',
  clientIdHint: 'Enter this ID in the sign-in settings of your application.',
  addresses: 'Return addresses',
  noAddresses: 'There are no return addresses yet.',
  address: 'New address',
  addressAbout: 'People come back to this address after they sign in.',
  addressHint:
    'Example: https://example.com/sign-in. You must have signed in within the last 5 minutes to add an address. You cannot delete an address on this page.',
  addressHttps: 'The address must start with https://. Example: https://example.com/sign-in',
  addressLocalhost: 'You cannot use localhost. Type the address of a site on the internet.',
  addressPath:
    'The path is missing. Add a path after the domain. Example: https://example.com/sign-in',
  addressMark: 'The address cannot contain # or *. Remove these characters.',
  addressCase: 'Type the domain in lower-case letters. Example: https://example.com/sign-in',
  addressIp: 'You cannot use an IP address. Type the domain of the site.',
  addressPort:
    'The port number is not valid. The port is the number after the colon that follows the domain. Delete it or type a number from 1 to 65535. Do not type 443.',
  addressInvalid:
    'The address is not valid. Check the domain and the path. Do not use spaces or accented letters.',
  addressLimit: 'An application can have at most 50 addresses. You cannot add a new one.',
  addressKnown: 'This address is already saved.',
  addAddress: 'Add address',
  addressAdded: 'The address was added.',
  invitations: 'Team invitations',
  noInvitations: 'There are no invitations yet.',
  email: 'E-mail address',
  emailAbout: 'The person can manage the connection settings of this application.',
  emailHint:
    'The person gets an e-mail. You must have signed in within the last 5 minutes to invite.',
  emailInvalid: 'Type the full e-mail address. Example: name@example.com',
  invite: 'Invite',
  invitedOnly: 'The invitation is saved. The person gets an e-mail in a few minutes.',
  invited:
    'The invitation is saved. The person gets an e-mail in a few minutes. If the person does not get it, send them the invitation page address yourself.',
  invitedListed:
    'The invitation is in the list. We do not know if the e-mail was sent. Send the invitation page address to the person yourself.',
  invitedListedOnly:
    'The invitation is in the list. We do not know if the e-mail was sent. Invite the person again after 10 minutes.',
  invitedRecently:
    'We prepared an e-mail for this person in the last 10 minutes. No new e-mail was sent. If the person does not get it, invite them again after 10 minutes.',
  emailFailed: 'The e-mail could not be sent. Invite the person again.',
  mailFailed: 'The e-mail could not be sent. No new invitation was saved. Try again later.',
  senderLimit:
    'You have reached the limit of e-mails for 24 hours. No new invitation was saved. Try again in 24 hours.',
  personLimit:
    'Too many invitation e-mails were prepared for this person in the last 24 hours. No new invitation was saved. Try again in 24 hours.',
  mailRefused:
    'We cannot send e-mail to this address. No new invitation was saved. Type another e-mail address of the person.',
  applicationDisabled: 'This application is closed. You cannot invite anyone to it.',
  acceptLabel: 'Invitation page address',
  acceptAbout:
    'The person opens this address. Then they sign in with the invited e-mail address. After that they accept the invitation.',
  acceptUnknown: 'The invitation page address was not found. Contact your support team.',
  copyAddress: 'Copy invitation page address',
  addressCopied: 'The address was copied.',
  addressNotCopied:
    'Could not copy. The address is selected now. On a computer use Ctrl+C or Command+C.',
  alreadyAccepted: 'This person has already accepted the invitation.',
  Invited: 'Waiting',
  Accepted: 'Accepted',
  usage: 'Usage',
  month: 'Month',
  activeUsers: 'People who signed in',
  freeLimit: 'Monthly free limit',
  freeRemaining: 'Left this month',
  person: '{count} person',
  people: '{count} people',
  forbidden: 'You are not allowed to do this. Contact your administrator.',
  empty: 'Fill in this field.',
  conflict: 'This record already exists. Check the list or use another value.',
  requestRejected: 'The server did not accept this value. Correct it and try again.',
  uncertain: 'The result is unknown. Check the list. If the record is not there, add it again.',
  uncertainWait: 'The result is unknown. Please wait. The list will be read again soon.',
  uncertainStill: 'The result is still unknown.',
  uncertainRetry: 'Select "Try again" in the list.',
  addressAbsent: 'The address is not in the list. You can add it again.',
  invitationAbsent: 'The invitation is not in the list. You can invite the person again.',
  uncertainOrganization:
    'The result is unknown. If the organization does not appear on this page, create it again.',
  rateLimited: 'You sent too many requests. Wait a moment and try again.',
  conflictOrganization: 'This name is in use. Type another name.',
  down: 'The identity service is not answering now. Try again later.',
  setup: 'This section is not set up on your site yet. Contact your support team.',
  noAccount:
    'You have no account in the identity service yet. Open the service and sign in once. Then come back and try again.',
  openService: 'Open the identity service (new tab)',
  badAddress: 'The address of the service is not valid. Contact your support team.',
  signIn: 'You need to sign in again for this section. Sign out first.',
  stale: 'Nothing was saved. You need to sign in again for this change.',
  staleReturn:
    'After you sign in, this page opens with the value you typed. If the field is empty, type the value again.',
  staleSignOut: 'Sign out first.',
  signOutReturn:
    'After you sign in, open this section again. The value you typed comes back. If the field is empty, type the value again.',
  signInAgain: 'Sign in again',
  signOut: 'Sign out',
  signOutFailed: 'Could not sign out. Try again later.',
};
const tr: Record<keyof typeof en, string> = {
  title: 'Kimlik',
  organization: 'Kurum',
  noOrganization: 'Henüz kurumunuz yok. Önce bir kurum oluşturun.',
  organizationName: 'Kurum adı',
  createOrganization: 'Kurum oluştur',
  readOnly:
    'Bu kurumun sahibi değilsiniz. Bu sayfada yalnız bilgileri görürsünüz. Davetleri yalnız kurumun sahibi görür.',
  applications: 'Uygulamalar',
  application: 'Uygulama',
  noApplications: 'Henüz uygulama yok.',
  addApplication: 'Uygulama ekle',
  applicationName: 'Uygulama adı',
  add: 'Ekle',
  environment: 'Uygulama ortamı',
  environmentShort: 'Uygulamayı ekledikten sonra ortamını bu sayfada değiştiremezsiniz.',
  environmentHint: 'Deneme için “Test” seçin. Gerçek kullanıcılar için “Canlı” seçin.',
  open: 'Aç',
  test: 'Test',
  live: 'Canlı',
  applicationAdded: 'Uygulama eklendi. Şimdi dönüş adresini ekleyin.',
  applicationFound: 'Uygulama listede var. Uygulamayı açın ve dönüş adresini ekleyin.',
  applicationAbsent: 'Uygulama listede yok. Uygulamayı yeniden ekleyebilirsiniz.',
  back: 'Uygulamalara dön',
  clientId: 'İstemci kimliği (client ID)',
  clientIdHint: 'Bu kimliği uygulamanızın giriş ayarlarına yazın.',
  addresses: 'Dönüş adresleri',
  noAddresses: 'Henüz dönüş adresi yok.',
  address: 'Yeni adres',
  addressAbout: 'Kişi giriş yapınca bu adrese döner.',
  addressHint:
    'Örnek: https://ornek.com/giris. Adres eklemek için son 5 dakika içinde giriş yapmış olmanız gerekir. Eklenen adresi bu sayfadan silemezsiniz.',
  addressHttps: 'Adres https:// ile başlamalı. Örnek: https://ornek.com/giris',
  addressLocalhost: 'localhost adresi kullanılamaz. İnternetteki bir sitenin adresini yazın.',
  addressPath: 'Adreste yol eksik. Alan adından sonra yolu yazın. Örnek: https://ornek.com/giris',
  addressMark: 'Adreste # ve * işaretleri olamaz. Bu işaretleri silin.',
  addressCase: 'Alan adını küçük harfle yazın. Örnek: https://ornek.com/giris',
  addressIp: 'IP adresi kullanılamaz. Sitenin alan adını yazın.',
  addressPort:
    'Port numarası geçersiz. Port, alan adından sonraki iki noktanın ardındaki sayıdır. Numarayı silin ya da 1 ile 65535 arasında bir sayı yazın. 443 yazmayın.',
  addressInvalid:
    'Adres geçersiz. Alan adını ve yolu denetleyin. Boşluk ve Türkçe harf kullanmayın.',
  addressLimit: 'Bir uygulamada en çok 50 adres olabilir. Yeni adres ekleyemezsiniz.',
  addressKnown: 'Bu adres zaten kayıtlı.',
  addAddress: 'Adresi ekle',
  addressAdded: 'Adres eklendi.',
  invitations: 'Ekip davetleri',
  noInvitations: 'Henüz davet yok.',
  email: 'E-posta adresi',
  emailAbout: 'Kişi bu uygulamanın bağlantı ayarlarını yönetebilir.',
  emailHint: 'Kişiye e-posta gider. Davet için son 5 dakika içinde giriş yapmış olmanız gerekir.',
  emailInvalid: 'E-posta adresini tam yazın. Örnek: ad@example.com',
  invite: 'Davet et',
  invitedOnly: 'Davet kaydedildi. Kişiye birkaç dakika içinde e-posta gider.',
  invited:
    'Davet kaydedildi. Kişiye birkaç dakika içinde e-posta gider. E-posta kişiye ulaşmazsa kabul adresini kişiye siz gönderin.',
  invitedListed:
    'Davet listede var. E-postanın gidip gitmediğini bilmiyoruz. Kabul adresini kişiye siz gönderin.',
  invitedListedOnly:
    'Davet listede var. E-postanın gidip gitmediğini bilmiyoruz. Kişiyi 10 dakika sonra yeniden davet edin.',
  invitedRecently:
    'Bu kişi için son 10 dakika içinde bir e-posta hazırladık. Yeni e-posta göndermedik. E-posta kişiye ulaşmazsa kişiyi 10 dakika sonra yeniden davet edin.',
  emailFailed: 'E-posta gönderilemedi. Kişiyi yeniden davet edin.',
  mailFailed: 'E-posta gönderilemedi. Yeni davet kaydedilmedi. Biraz sonra yeniden deneyin.',
  senderLimit:
    '24 saatlik e-posta sınırınız doldu. Yeni davet kaydedilmedi. 24 saat sonra yeniden deneyin.',
  personLimit:
    'Son 24 saatte bu kişi için çok sayıda davet e-postası hazırlandı. Yeni davet kaydedilmedi. 24 saat sonra yeniden deneyin.',
  mailRefused:
    'Bu adrese e-posta gönderemiyoruz. Yeni davet kaydedilmedi. Kişinin başka bir e-posta adresini yazın.',
  applicationDisabled: 'Bu uygulama kapalı. Bu uygulamaya kimseyi davet edemezsiniz.',
  acceptLabel: 'Kabul adresi',
  acceptAbout:
    'Kişi bu adresi açar. Sonra davet ettiğiniz e-posta adresiyle giriş yapar. Ardından daveti kabul eder.',
  acceptUnknown: 'Kabul adresi bulunamadı. Destek ekibinize başvurun.',
  copyAddress: 'Kabul adresini kopyala',
  addressCopied: 'Adres kopyalandı.',
  addressNotCopied:
    'Adres kopyalanamadı. Adres şimdi seçili. Bilgisayarda Ctrl+C ya da Command+C tuşlarına basın.',
  alreadyAccepted: 'Bu kişi daveti zaten kabul etti.',
  Invited: 'Bekliyor',
  Accepted: 'Kabul edildi',
  usage: 'Kullanım',
  month: 'Ay',
  activeUsers: 'Giriş yapan kişi',
  freeLimit: 'Aylık ücretsiz sınır',
  freeRemaining: 'Bu ay kalan',
  person: '{count} kişi',
  people: '{count} kişi',
  forbidden: 'Bu işlem için yetkiniz yok. Yöneticinize başvurun.',
  empty: 'Bu alanı doldurun.',
  conflict: 'Bu kayıt zaten var. Listeye bakın ya da başka bir değer yazın.',
  requestRejected: 'Sunucu bu değeri kabul etmedi. Değeri düzeltip yeniden deneyin.',
  uncertain: 'İşlemin sonucu bilinmiyor. Listeye bakın. Kayıt listede yoksa yeniden ekleyin.',
  uncertainWait: 'İşlemin sonucu bilinmiyor. Lütfen bekleyin. Liste birazdan yeniden okunacak.',
  uncertainStill: 'İşlemin sonucu hâlâ bilinmiyor.',
  uncertainRetry: 'Listedeki “Yeniden dene” düğmesine basın.',
  addressAbsent: 'Adres listede yok. Adresi yeniden ekleyebilirsiniz.',
  invitationAbsent: 'Davet listede yok. Yeniden davet edebilirsiniz.',
  uncertainOrganization:
    'İşlemin sonucu bilinmiyor. Kurum bu sayfada görünmezse yeniden oluşturun.',
  rateLimited: 'Çok sayıda istek gönderdiniz. Biraz bekleyip yeniden deneyin.',
  conflictOrganization: 'Bu ad kullanılıyor. Başka bir ad yazın.',
  down: 'Kimlik hizmeti şu an yanıt vermiyor. Biraz sonra yeniden deneyin.',
  setup: 'Bu bölüm sitenizde henüz kurulmadı. Destek ekibinize başvurun.',
  noAccount:
    'Kimlik hizmetinde henüz hesabınız yok. Hizmeti açıp bir kez giriş yapın. Sonra bu sayfaya dönüp yeniden deneyin.',
  openService: 'Kimlik hizmetini aç (yeni sekme)',
  badAddress: 'Hizmetin adresi geçersiz. Destek ekibinize başvurun.',
  signIn: 'Bu bölüm için yeniden giriş yapmanız gerekiyor. Önce oturumu kapatın.',
  stale: 'Kayıt yapılmadı. Bu işlem için yeniden giriş yapmanız gerekiyor.',
  staleReturn:
    'Girişten sonra bu sayfa yazdığınız değerle açılır. Alan boşsa değeri yeniden yazın.',
  staleSignOut: 'Önce oturumu kapatın.',
  signOutReturn:
    'Girişten sonra bu bölümü yeniden açın. Yazdığınız değer geri gelir. Alan boşsa değeri yeniden yazın.',
  signInAgain: 'Yeniden giriş yap',
  signOut: 'Oturumu kapat',
  signOutFailed: 'Oturum kapatılamadı. Biraz sonra yeniden deneyin.',
};
export const identityMessages = { en, tr };

/** The shared module texts that the page draws. They live in the shared catalogue. */
export const SHARED_TEXTS = [
  'loading',
  'retry',
  'cancel',
  'unavailable',
  'csrf',
  'expired',
  'failure',
  'invalid',
  'notFound',
] as const;

/** The page's own texts over the shared module texts. */
export function useText() {
  const locale = useModule()?.locale ?? 'tr';
  return useMemo(() => {
    const shared = Object.fromEntries(
      SHARED_TEXTS.map((key) => [key, translate(locale, `modules.common.${key}`)]),
    ) as Record<(typeof SHARED_TEXTS)[number], string>;
    return { ...shared, ...identityMessages[locale] };
  }, [locale]);
}
