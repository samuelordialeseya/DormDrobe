export function pages(contact, version) {
  return {
    privacy: ['Privacy Policy', [
      ['In short', 'Your wardrobe stays on this device, in the browser or app you use. You choose what to add and what to share. No sign-in, ads, analytics or location tracking. On a shared device, other people using the same browser or app may see your wardrobe.'],
      ['What the app saves', 'Samuel Ordiales operates DormDrobe independently in the Philippines. The app uses garment details, photos, notes, outfits, wear dates and place labels to organize your closet and suggest outfits locally. Place labels are names you enter, not GPS readings. Camera or photo access is optional. Choose only pictures you have permission to use.'],
      ['Storage and backups', 'In a browser or the installed web app, IndexedDB and local storage hold your wardrobe, preferences and terms acknowledgment for this site, and the service worker caches app files for offline use. In Expo Go, that app’s own storage holds your wardrobe and preferences. Data remains until deleted, cleared or evicted by your browser. Private browsing, changing domains or switching devices can make it unavailable. JSON backups can include photos in plain text. Keep them private. Your chosen backup provider may receive copies.'],
      ['When you connect', 'Google Firebase Hosting serves app files and may process your IP address, browser information and request details for delivery, reliability and security under its own retention schedule. The app does not send your wardrobe to Firebase. See <a href="https://firebase.google.com/support/privacy">Firebase privacy information</a>.'],
      ['If you ask for help', 'Your email provider and mine process your address and message so I can answer your request. I use it only for support and related legal obligations. I delete correspondence within 90 days of resolution unless legally required to keep it longer. Please omit photos, backups and private details.'],
      ['Your choices and rights', 'View and edit your wardrobe in the app. In Settings, export a copy or choose Delete All Local Data. Remove downloaded copies separately. I cannot recover or remotely delete your browser data. For information I hold, contact me to request access, correction, portability, blocking or deletion, or to object to processing. You may seek damages where applicable or complain to the <a href="https://privacy.gov.ph/">National Privacy Commission</a>.'],
      ['For younger students', 'Ask a parent or guardian to read this with you before you start. Use labels like “Home” instead of street addresses. Ask an adult before sending an email.'],
      ['Contact and changes', 'Privacy requests for Samuel Ordiales • '+contact+'. Changes appear here with a new effective date.']
    ]],
    terms: ['Terms of Service', [
      ['Using DormDrobe', 'By selecting Get Started you agree to these terms with Samuel Ordiales, an independent developer in the Philippines. If you are under 18, review these terms with your parent or guardian and use the app with their permission. If you disagree, do not continue.'],
      ['Free personal use', 'Use DormDrobe to organize your own wardrobe. Do not use the service unlawfully, interfere with its operation or upload material that violates another person’s rights. You can stop using the app at any time.'],
      ['Your content', 'You retain your rights to your photos and entries. Only use content you have permission to use. You control copies you export or share. The <a href="/privacy">Privacy Policy</a> explains storage and your choices.'],
      ['Software and credits', 'DormDrobe is independent and is not affiliated with or endorsed by Batangas State University or any clothing brand. The project and its dependencies are subject to their <a href="/licenses">open-source licenses</a>. Product names belong to their respective owners.'],
      ['Keep a backup', 'Storage belongs to the browser or app you use and, on the web, to the site. Save a private backup before clearing data, changing phones, switching sites or restoring a file. There is no cloud account to recover lost items.'],
      ['Availability and responsibility', 'Features may change or be discontinued. The app is provided as available and may contain errors. Check packing suggestions yourself. To the extent Philippine law permits, the developer disclaims implied warranties and liability for indirect losses. Nothing limits rights or remedies that cannot lawfully be excluded.'],
      ['Changes and questions', 'Philippine law governs these terms. Material changes will be shown for review before continued use. Contact Samuel Ordiales at '+contact+'.']
    ]],
    support: ['Help & Support', [
      ['Install DormDrobe', 'Open the home page online. On iPhone or iPad, open Safari, tap Share, then Add to Home Screen. On Android, open Chrome’s menu and choose Install app or Add to Home screen. On desktop, use the install icon in Chrome or Edge if available.'],
      ['Can I use it offline?', 'Allow the first online visit to finish. Reopen offline to check the app is ready before travelling. If a screen is stuck, reconnect and reload. Check for Updates in Settings after finishing edits.'],
      ['Where is my wardrobe?', 'Use the same browser, site and profile. An installed app may have separate storage, and so may the browser that opens inside Messenger, Facebook, Instagram or TikTok. Open the link in Safari or Chrome instead. Export before switching. If storage is full, export immediately, free up device space and retry. Avoid clearing site data until you have a backup.'],
      ['How do I transfer or remove data?', 'In Settings, choose Export Backup. On the other device, choose Restore from Backup in Settings, which replaces the wardrobe there. Clear Wardrobe keeps your place names. Delete All Local Data also removes your place names, preferences and the terms acknowledgment. Delete backup files separately.'],
      ['Report a problem', 'Include the device, browser, app version and steps to reproduce. Never attach your wardrobe backup. For privacy requests or help, contact Samuel Ordiales • '+contact+'.']
    ]],
    about: ['About DormDrobe', [
      ['One wardrobe, two places', 'Built for students and commuters who split their week between home and a dorm. Track laundry, plan an outfit and check what is already in your bag.'],
      ['Independent and free', 'DormDrobe '+version+' is made by Samuel Ordiales in the Philippines. It is an independent project with no university affiliation, ads or account requirement.'],
      ['Credits', 'Built with Expo, React Native Web and React Navigation. See <a href="/licenses">licenses and acknowledgments</a>.'],
      ['Contact', contact]
    ]]
  }
}