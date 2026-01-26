const db = require('./models/database');

// Create seed data
function seed() {
  console.log('Seeding database...');

  // Create admin user (upicaso)
  const adminStmt = db.prepare(`
    INSERT OR IGNORE INTO users (google_id, name, email, is_anonymous)
    VALUES (?, ?, ?, ?)
  `);
  adminStmt.run('admin_upicaso', 'upicaso', 'upicaso@gmail.com', 0);
  const admin = db.prepare('SELECT * FROM users WHERE google_id = ?').get('admin_upicaso');
  console.log('Admin user created:', admin.name);

  // Create anonymous users
  const anon1Stmt = db.prepare(`
    INSERT OR IGNORE INTO users (google_id, name, is_anonymous)
    VALUES (?, ?, ?)
  `);
  anon1Stmt.run('anon_seed_1', '즐거운펭귄42', 1);
  const anon1 = db.prepare('SELECT * FROM users WHERE google_id = ?').get('anon_seed_1');

  const anon2Stmt = db.prepare(`
    INSERT OR IGNORE INTO users (google_id, name, is_anonymous)
    VALUES (?, ?, ?)
  `);
  anon2Stmt.run('anon_seed_2', '행복한고양이88', 1);
  const anon2 = db.prepare('SELECT * FROM users WHERE google_id = ?').get('anon_seed_2');

  console.log('Anonymous users created:', anon1.name, anon2.name);

  // Create posts
  const postStmt = db.prepare(`
    INSERT INTO posts (user_id, title, content)
    VALUES (?, ?, ?)
  `);

  // Admin post
  const existingPosts = db.prepare('SELECT COUNT(*) as count FROM posts').get();
  if (existingPosts.count === 0) {
    postStmt.run(
      admin.id,
      '커뮤니티에 오신 것을 환영합니다!',
      `안녕하세요, 커뮤니티 관리자 upicaso입니다.

이 커뮤니티는 자유롭게 글을 쓰고 소통할 수 있는 공간입니다.

주요 기능:
- 게시판: 글 작성, 수정, 삭제 및 댓글
- 파일 첨부: 이미지와 문서 파일 첨부 가능
- 실시간 채팅: 1:1 채팅 기능
- 익명 로그인: 구글 계정 없이도 익명으로 이용 가능

즐거운 시간 보내세요!`
    );
    console.log('Admin post created');

    // Anonymous user 1 post
    postStmt.run(
      anon1.id,
      '첫 익명 게시글입니다',
      `익명으로 글을 작성해봤어요!

로그인 없이도 글을 쓸 수 있어서 편리하네요.
다만 세션이 끊기면 이 계정은 다시 사용할 수 없다는 점 참고하세요.

다들 반가워요~`
    );
    console.log('Anonymous post 1 created');

    // Anonymous user 2 post
    postStmt.run(
      anon2.id,
      '채팅 기능 테스트해봤습니다',
      `실시간 채팅 기능이 있어서 테스트해봤어요.

상대방이 타이핑 중이면 "입력 중..." 이라고 표시되고,
파일도 주고받을 수 있더라고요.

다만 익명 사용자는 세션이 끊기면 채팅을 더 이상 받을 수 없으니
중요한 대화는 구글 로그인 후 하시는 게 좋을 것 같아요.`
    );
    console.log('Anonymous post 2 created');

    // Add some comments
    const commentStmt = db.prepare(`
      INSERT INTO comments (post_id, user_id, content)
      VALUES (?, ?, ?)
    `);

    const posts = db.prepare('SELECT * FROM posts ORDER BY id').all();

    // Admin comments on anon posts
    commentStmt.run(posts[1].id, admin.id, '환영합니다! 자유롭게 이용해주세요.');
    commentStmt.run(posts[2].id, admin.id, '좋은 피드백 감사합니다. 익명 사용자 안내 문구 추가하겠습니다!');

    // Anon comments
    commentStmt.run(posts[0].id, anon1.id, '좋은 커뮤니티 만들어주셔서 감사해요!');
    commentStmt.run(posts[0].id, anon2.id, '채팅 기능이 특히 마음에 드네요 ㅎㅎ');

    console.log('Comments created');
  } else {
    console.log('Posts already exist, skipping...');
  }

  console.log('Seeding complete!');
}

seed();
