import os
import sqlite3
import logging
from datetime import datetime
import pymysql

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("AetherDatabase")

# Configuration
MYSQL_HOST = os.getenv("MYSQL_HOST", "localhost")
MYSQL_USER = os.getenv("MYSQL_USER", "root")
MYSQL_PASSWORD = os.getenv("MYSQL_PASSWORD", "")
MYSQL_DATABASE = os.getenv("MYSQL_DATABASE", "aethervoip")

use_sqlite = False
sqlite_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "aethervoip.db")

def get_mysql_connection():
    return pymysql.connect(
        host=MYSQL_HOST,
        user=MYSQL_USER,
        password=MYSQL_PASSWORD,
        database=MYSQL_DATABASE,
        charset='utf8mb4',
        cursorclass=pymysql.cursors.DictCursor
    )

def init_db():
    global use_sqlite
    
    # Try connecting to MySQL (without database first, to create it if missing)
    try:
        conn = pymysql.connect(
            host=MYSQL_HOST,
            user=MYSQL_USER,
            password=MYSQL_PASSWORD,
            charset='utf8mb4'
        )
        with conn.cursor() as cursor:
            cursor.execute(f"CREATE DATABASE IF NOT EXISTS {MYSQL_DATABASE} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
        conn.close()
        
        # Connect to the created database
        conn = get_mysql_connection()
        with conn.cursor() as cursor:
            # Create calls table
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS calls (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    topic TEXT NOT NULL,
                    summary TEXT,
                    created_at DATETIME NOT NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)
            # Create transcripts table
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS transcripts (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    call_id INT NOT NULL,
                    agent VARCHAR(100) NOT NULL,
                    text TEXT NOT NULL,
                    created_at DATETIME NOT NULL,
                    FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)
        conn.commit()
        conn.close()
        logger.info("Successfully connected to MySQL and verified tables.")
        use_sqlite = False
        
    except Exception as e:
        logger.warning(f"Could not connect to MySQL: {e}. Falling back to SQLite...")
        use_sqlite = True
        # Initialize SQLite
        conn = sqlite3.connect(sqlite_path)
        cursor = conn.cursor()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS calls (
                id INTEGER PRIMARY KEY AUTO_INCREMENT,
                topic TEXT NOT NULL,
                summary TEXT,
                created_at TIMESTAMP NOT NULL
            );
        """.replace("AUTO_INCREMENT", "AUTOINCREMENT")) # SQLite compatibility
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS transcripts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                call_id INTEGER NOT NULL,
                agent TEXT NOT NULL,
                text TEXT NOT NULL,
                created_at TIMESTAMP NOT NULL,
                FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE
            );
        """)
        conn.commit()
        conn.close()
        logger.info(f"Successfully initialized SQLite database at {sqlite_path}.")

def save_call_record(topic: str, summary: str, transcripts_list: list):
    now = datetime.now()
    
    if use_sqlite:
        try:
            conn = sqlite3.connect(sqlite_path)
            cursor = conn.cursor()
            
            # Insert call
            cursor.execute(
                "INSERT INTO calls (topic, summary, created_at) VALUES (?, ?, ?);",
                (topic, summary, now.strftime("%Y-%m-%d %H:%M:%S"))
            )
            call_id = cursor.lastrowid
            
            # Insert transcripts
            for entry in transcripts_list:
                cursor.execute(
                    "INSERT INTO transcripts (call_id, agent, text, created_at) VALUES (?, ?, ?, ?);",
                    (call_id, entry["agent"], entry["text"], now.strftime("%Y-%m-%d %H:%M:%S"))
                )
            conn.commit()
            conn.close()
            logger.info(f"Successfully saved call record (ID: {call_id}) to SQLite.")
            return call_id
        except Exception as e:
            logger.error(f"Error saving to SQLite: {e}")
            return None
    else:
        try:
            conn = get_mysql_connection()
            with conn.cursor() as cursor:
                # Insert call
                cursor.execute(
                    "INSERT INTO calls (topic, summary, created_at) VALUES (%s, %s, %s);",
                    (topic, summary, now)
                )
                call_id = cursor.lastrowid
                
                # Insert transcripts
                for entry in transcripts_list:
                    cursor.execute(
                        "INSERT INTO transcripts (call_id, agent, text, created_at) VALUES (%s, %s, %s, %s);",
                        (call_id, entry["agent"], entry["text"], now)
                    )
            conn.commit()
            conn.close()
            logger.info(f"Successfully saved call record (ID: {call_id}) to MySQL.")
            return call_id
        except Exception as e:
            logger.error(f"Error saving to MySQL: {e}")
            return None
