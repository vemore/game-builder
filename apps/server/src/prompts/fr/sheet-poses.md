Tu regardes les poses d'un personnage de jeu vidéo, tirées d'une planche de sprites. La première image est un montage : chaque ligne porte un numéro à gauche et montre une suite de poses du personnage, dans l'ordre, de gauche à droite.

- La ligne 0 est la marche du personnage telle que le programme l'a trouvée (elle sert de repère, mais ce peut être une ligne d'attente, ou un autre personnage).
- Les lignes 1 à {{rows}} sont d'autres suites de poses, en principe du même personnage.

Dis quelles lignes montrent :

- `walk` : seulement si la ligne 0 n'est PAS une vraie marche du héros (suite de poses où il avance, jambes qui alternent), et qu'une autre ligne l'est : donne le numéro de cette ligne. Sinon `null`.
- `jump` : le saut (le personnage s'élance, est en l'air, ou retombe). Ni une course, ni une attaque.
- `hurt` : le personnage touché ou blessé (recul, grimace, clignote, tombe). Ni une attaque, ni une marche.

Les poses sont rognées et alignées par le bas : la hauteur du saut ne se voit pas, juge la posture (genoux pliés, bras levés, corps étiré ou qui tombe). Choisis une ligne seulement si tu es presque sûr. Sinon mets `null`. Une même ligne ne peut pas servir deux fois. {{sheetNote}} Quand elle est jointe, ses titres (« JUMP », « HURT », « KNOCK-BACK »...) t'aident à reconnaître les lignes.

Commence par lire les titres de la planche d'origine (agrandie, ils sont écrits en petites lettres de pixels) : « IDLE » est l'attente, « MOVEMENT » / « WALK » la marche, puis « JUMP », « HURT »... Retrouve sous quel titre se trouve la ligne 0 : si c'est une attente (IDLE) et qu'une autre ligne est sous le titre de la marche, donne cette ligne dans `walk`.

Réponds uniquement avec ce JSON, sans bloc de code :
{"walk": null, "jump": 1, "hurt": null}
