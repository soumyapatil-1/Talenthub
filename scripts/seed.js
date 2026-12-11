// Creates demo data. Password for all demo accounts: Pass@1234  (dummy data only)
const bcrypt = require('bcryptjs');
const repo = require('../src/repositories');
const auth = require('../src/services/authService');
repo.reset();
repo.users.insert({ name: 'Placement Coordinator', email: 'coordinator@college.edu', role: 'coordinator', passwordHash: bcrypt.hashSync('Pass@1234', 10) });
auth.register({ name: 'ABC Technologies', email: 'hr@abc.com', password: 'Pass@1234', role: 'company' });
auth.register({ name: 'Rahul', email: 'rahul@college.edu', password: 'Pass@1234', role: 'student', branch: 'CSE', cgpa: 8.2, backlogs: 1 });
auth.register({ name: 'Priya', email: 'priya@college.edu', password: 'Pass@1234', role: 'student', branch: 'CSE', cgpa: 6.5, backlogs: 0 });
console.log('Seeded. Logins: coordinator@college.edu | hr@abc.com | rahul@college.edu | priya@college.edu   Password: Pass@1234');
