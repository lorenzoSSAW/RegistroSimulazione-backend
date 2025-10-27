const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
app.use(express.json());
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });

const dbFile = path.join(__dirname, 'registro.db');
const db = new sqlite3.Database(dbFile);

db.serialize(()=>{
  db.run("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT, password TEXT, role TEXT, classId TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS classes (id TEXT PRIMARY KEY)");
  db.run("CREATE TABLE IF NOT EXISTS presences (id INTEGER PRIMARY KEY AUTOINCREMENT, classId TEXT, studentId TEXT, date TEXT, hour INTEGER, status TEXT, byUser TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS grades (id INTEGER PRIMARY KEY AUTOINCREMENT, classId TEXT, studentId TEXT, subject TEXT, grade INTEGER, comment TEXT, byUser TEXT)");
});

io.on('connection', socket => {
  socket.on('join_class', ({ classId }) => socket.join(`class_${classId}`));
  socket.on('leave_class', ({ classId }) => socket.leave(`class_${classId}`));
  socket.on('presence_change', (payload) => io.to(`class_${payload.classId}`).emit('presence_updated', payload));
  socket.on('grade_change', (payload) => io.to(`class_${payload.classId}`).emit('grade_updated', payload));
});

app.get('/api/hello', (req,res)=> res.json({ ok:true }));

app.post('/api/login', (req,res)=>{
  const { id, password } = req.body;
  db.get('SELECT * FROM users WHERE id = ?', [id], (err,row)=>{
    if(err) return res.status(500).json({ error: 'db' });
    if(!row) return res.status(401).json({ error: 'User not found' });
    if(row.password !== password) return res.status(401).json({ error: 'Invalid password' });
    res.json({ id: row.id, name: row.name, role: row.role, classId: row.classId });
  });
});

app.get('/api/classes/:id', (req,res)=>{
  const id = req.params.id;
  db.all('SELECT id,name,role,classId FROM users WHERE classId = ? AND role = ?', [id,'student'], (err,students)=>{
    if(err) return res.status(500).json({ error:'db' });
    db.all('SELECT * FROM presences WHERE classId = ?', [id], (err2,pres)=>{
      db.all('SELECT * FROM grades WHERE classId = ?', [id], (err3,grades)=>{
        res.json({ id, students, presences: pres, grades });
      });
    });
  });
});

app.post('/api/classes/:id/presence', (req,res)=>{
  const id = req.params.id;
  const { studentId, date, hour, status, byUser } = req.body;
  db.run('INSERT INTO presences (classId, studentId, date, hour, status, byUser) VALUES (?,?,?,?,?,?)', [id, studentId, date, hour, status, byUser], function(err){
    if(err) return res.status(500).json({ error:'db' });
    const payload = { classId:id, studentId, date, hour, status, byUser };
    io.to(`class_${id}`).emit('presence_updated', payload);
    res.json({ ok:true, payload });
  });
});

app.post('/api/classes/:id/grade', (req,res)=>{
  const id = req.params.id;
  const { studentId, subject, grade, comment, byUser } = req.body;
  db.run('INSERT INTO grades (classId, studentId, subject, grade, comment, byUser) VALUES (?,?,?,?,?,?)', [id, studentId, subject, grade, comment, byUser], function(err){
    if(err) return res.status(500).json({ error:'db' });
    const payload = { classId:id, studentId, subject, grade, comment, byUser };
    io.to(`class_${id}`).emit('grade_updated', payload);
    res.json({ ok:true, payload });
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, ()=> console.log('Server listening on', PORT));
