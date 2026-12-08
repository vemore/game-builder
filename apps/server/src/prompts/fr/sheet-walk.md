Tu regardes les poses d'un personnage de jeu vidéo, tirées d'une planche de sprites. La première image est un montage : la ligne 0 montre les {{poses}} poses que le programme a prises pour la marche, dans l'ordre, de gauche à droite (pose 1 à pose {{poses}}). La deuxième image est la planche d'origine, agrandie, avec ses titres éventuels (« IDLE » attente, « MOVEMENT » / « WALK » marche...).

La planche n'a pas d'autre ligne. Dis si cette ligne mélange la marche avec autre chose (des poses d'attente, de face, d'attaque ou de saut) :

- si toute la ligne est la marche, ou si tu n'es pas presque sûr : `from` et `to` valent `null` ;
- sinon, donne la première (`from`) et la dernière (`to`) pose de la vraie marche : des poses qui se suivent, au moins deux, où le personnage avance et où ses jambes alternent.

Réponds uniquement avec ce JSON, sans bloc de code :
{"from": null, "to": null}
