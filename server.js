
// -------------------- IMPORTS --------------------
const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const session = require('express-session');
const db = require('./db'); // fichier db.js pour la connexion MySQL

const app = express();

// -------------------- MIDDLEWARES --------------------
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: 'secret123',
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false } // à true seulement si HTTPS
}));

// -------------------- PROTECTION DES ROUTES --------------------
const protect = (role) => (req, res, next) => {
  if (!req.session.user) return res.redirect('/');
  if (role && req.session.user.role !== role) return res.redirect('/');
  next();
};

// -------------------- PAGE DE CONNEXION --------------------
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/login.html'));
});

// -------------------- AUTHENTIFICATION --------------------
app.post('/login', (req, res) => {
  const { email, password } = req.body;
  const sql = 'SELECT * FROM Utilisateur WHERE email = ? AND mdp_hash = ?';

  db.query(sql, [email, password], (err, results) => {
    if (err) throw err;

    if (results.length > 0) {
      const user = results[0];
      req.session.user = user;

      // Redirection selon le rôle
      switch (user.role) {
        case 'etudiant':
          return res.redirect('/dashboard-etudiant');
        case 'enseignant':
          return res.redirect('/dashboard-enseignant');
        case 'admin':
          return res.redirect('/dashboard-admin');
        case 'chef':
          return res.redirect('/dashboard-chef');
        default:
          return res.redirect('/');
      }
    } else {
      res.send('<h2>Email ou mot de passe incorrect</h2><a href="/">Retour</a>');
    }
  });
});

// -------------------- DASHBOARDS --------------------
app.get('/dashboard-etudiant', protect('etudiant'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/dashboard-etudiant.html'));
});
app.get('/dashboard-enseignant', protect('enseignant'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/dashboard-enseignant.html'));
});
app.get('/dashboard-admin', protect('admin'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/dashboard-admin.html'));
});
app.get('/dashboard-chef', protect('chef'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/dashboard-chef.html'));
});

// -------------------- PROFIL ÉTUDIANT --------------------
app.get('/profil', protect('etudiant'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/profil-etudiant.html'));
});

app.get('/api/profil', protect('etudiant'), (req, res) => {
  const userId = req.session.user.id;
  const sql = `
    SELECT u.nom, u.prenom, u.email, u.role, u.login,
           d.nom AS departement, s.nom AS specialite, g.nom AS groupe
    FROM Utilisateur u
    LEFT JOIN Etudiant e ON e.id_utilisateur = u.id
    LEFT JOIN Specialite s ON e.id_specialite = s.id
    LEFT JOIN Departement d ON s.id_departement = d.id
    LEFT JOIN Groupe g ON g.id = e.id_groupe
    WHERE u.id = ?
  `;
  db.query(sql, [userId], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (results.length === 0) return res.status(404).json({ error: 'Utilisateur non trouvé' });
    res.json(results[0]);
  });
});

// -------------------- NOTIFICATIONS ÉTUDIANT --------------------
app.get('/notifications', protect('etudiant'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/notifications-etudiant.html'));
});

app.get('/api/notifications', protect('etudiant'), (req, res) => {
  const userId = req.session.user.id;
  const sql = `
    SELECT 
      m.id,
      m.contenu,
      m.date AS date_envoi,
      u.nom AS expediteur_nom,
      u.prenom AS expediteur_prenom
    FROM Message m
    JOIN Utilisateur u ON u.id = m.id_expediteur
    WHERE m.id_destinataire = ?
    ORDER BY m.date DESC
  `;
  db.query(sql, [userId], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });

    // ✅ Conversion de la date MySQL → ISO standard (lisible par JS)
    const formatted = results.map(r => ({
      ...r,
      date: r.date_envoi ? new Date(r.date_envoi).toISOString() : null
    }));

    res.json(formatted);
  });
});

// -------------------- NOTIFICATIONS CHEF --------------------
app.get('/notifications-chef', protect('chef'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/notifications-chef.html'));
});

app.get('/api/notifications-chef', protect('chef'), (req, res) => {
  const userId = req.session.user.id;
  const sql = `
    SELECT 
      m.id,
      m.contenu,
      m.date AS date_envoi,
      u.nom AS expediteur_nom,
      u.prenom AS expediteur_prenom
    FROM Message m
    JOIN Utilisateur u ON u.id = m.id_expediteur
    WHERE m.id_destinataire = ?
    ORDER BY m.date DESC
  `;
  db.query(sql, [userId], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });

    const formatted = results.map(r => ({
      ...r,
      date: r.date_envoi ? new Date(r.date_envoi).toISOString() : null
    }));

    res.json(formatted);
  });
});

// -------------------- MESSAGERIES --------------------
app.get('/messagerie', protect('etudiant'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/messagerie-etudiant.html'));
});

app.get('/messagerie-chef', protect('chef'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/messagerie-chef.html'));
});

// -------------------- ENVOYER UN MESSAGE --------------------
app.post('/api/envoyer-message', protect('etudiant'), (req, res) => {
  const id_expediteur = req.session.user.id;
  const { destinataire, contenu } = req.body;

  if (!destinataire || !contenu.trim()) {
    return res.status(400).json({ error: 'Destinataire ou contenu manquant' });
  }

  db.query('SELECT id FROM Utilisateur WHERE id = ?', [destinataire], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    if (result.length === 0) return res.status(404).json({ error: 'Destinataire introuvable' });

    const sql = 'INSERT INTO Message (id_expediteur, id_destinataire, contenu, date) VALUES (?, ?, ?, NOW())';
    db.query(sql, [id_expediteur, destinataire, contenu], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ success: true, message: 'Message envoyé avec succès !' });
    });
  });
});

// --- Envoi de message par le Chef ---
app.post('/api/send-message', protect('chef'), (req, res) => {
  const id_expediteur = req.session.user.id;
  const { destinataire, contenu } = req.body;

  if (!destinataire || !contenu.trim()) {
    return res.status(400).json({ error: 'Destinataire ou contenu manquant' });
  }

  db.query('SELECT id FROM Utilisateur WHERE id = ?', [destinataire], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    if (result.length === 0) return res.status(404).json({ error: 'Destinataire introuvable' });

    const sql = 'INSERT INTO Message (id_expediteur, id_destinataire, contenu, date) VALUES (?, ?, ?, NOW())';
    db.query(sql, [id_expediteur, destinataire, contenu], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ success: true, message: 'Message envoyé avec succès !' });
    });
  });
});

// -------------------- API UTILISATEURS PAR RÔLE --------------------
app.get('/api/utilisateur-role/:role', (req, res) => {
  const role = req.params.role;
  db.query('SELECT id, nom, prenom FROM Utilisateur WHERE role = ?', [role], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

// -------------------- DÉPARTEMENTS / SPÉCIALITÉS / ÉTUDIANTS --------------------
app.get('/api/departements', (req, res) => {
  db.query('SELECT id, nom FROM Departement', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.get('/api/specialites/:depId', (req, res) => {
  db.query('SELECT id, nom FROM Specialite WHERE id_departement = ?', [req.params.depId], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.get('/api/etudiants-specialite/:specId', (req, res) => {
  db.query(`
    SELECT u.id, u.nom, u.prenom
    FROM Utilisateur u
    JOIN Etudiant e ON e.id_utilisateur = u.id
    WHERE e.id_specialite = ?
  `, [req.params.specId], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

// -------------------- VÉRIFICATION DE SESSION --------------------
app.get('/api/check-session', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Non connecté' });
  res.json({ success: true, user: req.session.user });
});
// -------------------- Notes étudiant --------------------
app.get('/notes', protect('etudiant'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views/notes-etudiant.html'));
});
app.get('/api/notes', protect('etudiant'), (req, res) => {
  // Vérification de la session utilisateur
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "Utilisateur non authentifié" });
  }

  const userId = req.session.user.id; // l'étudiant connecté
  const etudiantNom = req.session.user.nom + " " + req.session.user.prenom;

  // ✅ Requête : récupérer seulement les matières et notes de CET étudiant
  const query = `
    SELECT 
      m.nom AS matiere,
      n.note,
      n.date_note
    FROM matiere m
    JOIN note n ON n.id_matiere = m.id
    WHERE n.id_etudiant = ?
    ORDER BY m.nom ASC
  `;

  db.query(query, [userId], (err, results) => {
    if (err) {
      console.error("❌ Erreur SQL:", err.message);
      return res.status(500).json({ error: "Erreur interne du serveur" });
    }

    if (!results || results.length === 0) {
      console.log(`ℹ️ Aucune note trouvée pour l'étudiant ID: ${userId}`);
      return res.json({ matieres: [], moyenne_generale: 0, etudiant_nom: etudiantNom });
    }

    // ✅ Calcul moyenne
    const notes = results.map(r => parseFloat(r.note)).filter(n => !isNaN(n));
    const moyenne_generale = notes.length
      ? parseFloat((notes.reduce((a, b) => a + b, 0) / notes.length).toFixed(2))
      : 0;

    console.log(`✅ ${results.length} notes récupérées pour ${etudiantNom} (ID ${userId})`);
    res.json({
      matieres: results,
      moyenne_generale,
      etudiant_nom: etudiantNom
    });
  });
});


// -------------------- DÉCONNEXION --------------------
app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

// -------------------- LANCEMENT DU SERVEUR --------------------
const PORT = 3000;
app.listen(PORT, () => console.log(`🚀 Serveur démarré sur http://localhost:${PORT}`));
