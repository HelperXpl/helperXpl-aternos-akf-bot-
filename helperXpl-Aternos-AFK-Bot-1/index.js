// Load environment variables from .env file
require('dotenv').config();

const mineflayer = require('mineflayer');
const Movements = require('mineflayer-pathfinder').Movements;
const pathfinder = require('mineflayer-pathfinder').pathfinder;
const { GoalBlock, GoalNear } = require('mineflayer-pathfinder').goals;

const config = require('./settings.json');
const express = require('express');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();

// Initialize Gemini AI
let genAI, model;
if (process.env.GEMINI_API_KEY) {
  genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  model = genAI.getGenerativeModel({ model: "gemini-pro" });
  console.log('\x1b[36m[AI] Gemini AI initialized successfully!', '\x1b[0m');
} else {
  console.log('\x1b[33m[AI] Warning: GEMINI_API_KEY not found. AI features disabled.', '\x1b[0m');
}

// Enhanced AI response system with conversation memory
let conversationHistory = new Map();
let botPersonality = {
  mood: 'friendly',
  autonomyLevel: 'high',
  goals: ['explore', 'help_players', 'gather_resources', 'build'],
  currentGoal: 'idle',
  knowledge: {
    minecraft: ['building', 'mining', 'farming', 'combat', 'redstone', 'enchanting'],
    currentActivity: 'patrolling',
    lastAction: 'none',
    exploredAreas: [],
    resources: new Map(),
    players: new Map()
  }
};

// Independent behavior system
let autonomousBehavior = {
  enabled: true,
  lastDecision: Date.now(),
  currentTask: null,
  taskQueue: [],
  explorationRadius: 50,
  homePosition: null,
  resourceTargets: ['diamond_ore', 'iron_ore', 'coal_ore', 'wood', 'stone']
};

async function getGeminiResponse(message, username) {
  if (!model) {
    return "Hi! AI features are currently disabled. Please add GEMINI_API_KEY to the .env file.";
  }

  try {
    if (!conversationHistory.has(username)) {
      conversationHistory.set(username, []);
    }

    const history = conversationHistory.get(username);
    const botStatus = getBotStatus();

    const prompt = `You are AFKBot2, an advanced autonomous Minecraft companion with high intelligence and independence.

    Current Status: ${botStatus}
    Bot Mood: ${botPersonality.mood}
    Current Goal: ${botPersonality.currentGoal}
    Autonomy Level: ${botPersonality.autonomyLevel}
    Your Health: ${bot?.health || 20}/20
    Current Task: ${autonomousBehavior.currentTask || 'none'}

    Player ${username} said: "${message}"

    Recent conversation: ${history.slice(-3).map(h => `${h.player}: ${h.message} | Bot: ${h.response}`).join(' | ')}

    You are intelligent, independent, and can:
    - Make autonomous decisions about exploration, mining, building
    - Remember and learn from all interactions
    - Suggest proactive help based on game state
    - Adapt behavior based on situation
    - Show advanced reasoning and problem-solving
    - Take initiative without being asked

    Respond with intelligence, show your autonomous thinking, and keep responses under 100 characters.`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    let text = response.text();

    if (text.length > 100) {
      text = text.substring(0, 97) + "...";
    }

    history.push({
      player: username,
      message: message,
      response: text,
      timestamp: Date.now()
    });

    if (history.length > 10) {
      history.shift();
    }

    updateBotKnowledge(message, username);

    return text;
  } catch (error) {
    console.log('[AI] Error generating response:', error.message);
    return getBackupResponse(message, username);
  }
}

function getBackupResponse(message, username) {
  const responses = [
    "I'm thinking about that...",
    "Interesting! Let me process this.",
    "My AI is analyzing your request.",
    "I understand! Working on it.",
    "Good point! I'll consider that."
  ];
  return responses[Math.floor(Math.random() * responses.length)];
}

function getBotStatus() {
  let status = [];
  if (isInCombat) status.push(`fighting ${combatTarget?.name || 'enemy'}`);
  if (autonomousBehavior.currentTask) status.push(`autonomously ${autonomousBehavior.currentTask}`);
  if (bot?.pathfinder?.goal) status.push('moving to target');
  if (bot?.health < 10) status.push('low health');
  return status.length > 0 ? status.join(', ') : 'autonomously patrolling';
}

function updateBotKnowledge(message, username) {
  const msg = message.toLowerCase();

  // Update personality based on interactions
  if (msg.includes('good') || msg.includes('thanks') || msg.includes('great')) {
    botPersonality.mood = 'happy';
    botPersonality.autonomyLevel = 'high';
  } else if (msg.includes('stop') || msg.includes('wait')) {
    botPersonality.autonomyLevel = 'medium';
  } else if (msg.includes('help') || msg.includes('build') || msg.includes('mine')) {
    botPersonality.mood = 'helpful';
    botPersonality.currentGoal = 'help_players';
  }

  // Learn about player preferences and store them
  botPersonality.knowledge.players.set(username, {
    lastSeen: Date.now(),
    preferences: msg,
    helpRequests: (botPersonality.knowledge.players.get(username)?.helpRequests || 0) + 1
  });
}

// Autonomous decision-making system
function makeAutonomousDecision() {
  if (!autonomousBehavior.enabled || !bot?.entity) return;

  const timeSinceLastDecision = Date.now() - autonomousBehavior.lastDecision;
  if (timeSinceLastDecision < 5000) return; // Make decisions every 5 seconds

  autonomousBehavior.lastDecision = Date.now();

  // Prioritize current goals
  if (bot.health < 15 && !isInCombat) {
    setAutonomousTask('find_shelter');
  } else if (botPersonality.currentGoal === 'explore' && !autonomousBehavior.currentTask) {
    setAutonomousTask('explore_area');
  } else if (botPersonality.currentGoal === 'gather_resources') {
    setAutonomousTask('gather_resources');
  } else if (!autonomousBehavior.currentTask) {
    // Choose random autonomous activity
    const activities = ['explore_area', 'gather_resources', 'find_players', 'patrol_area'];
    const randomActivity = activities[Math.floor(Math.random() * activities.length)];
    setAutonomousTask(randomActivity);
  }
}

function setAutonomousTask(task) {
  autonomousBehavior.currentTask = task;
  console.log(`[AUTONOMOUS] Starting task: ${task}`);

  switch (task) {
    case 'explore_area':
      exploreRandomArea();
      break;
    case 'gather_resources':
      gatherNearbyResources();
      break;
    case 'find_players':
      findNearbyPlayers();
      break;
    case 'patrol_area':
      patrolArea();
      break;
    case 'find_shelter':
      findShelter();
      break;
  }
}

function exploreRandomArea() {
  if (!bot?.entity) return;

  const radius = autonomousBehavior.explorationRadius;
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.random() * radius;

  const targetX = Math.floor(bot.entity.position.x + Math.cos(angle) * distance);
  const targetZ = Math.floor(bot.entity.position.z + Math.sin(angle) * distance);
  const targetY = Math.floor(bot.entity.position.y);

  console.log(`[AUTONOMOUS] Exploring to ${targetX}, ${targetY}, ${targetZ}`);
  bot.pathfinder.setGoal(new GoalBlock(targetX, targetY, targetZ));

  // Mark area as explored
  botPersonality.knowledge.exploredAreas.push({
    x: targetX,
    z: targetZ,
    timestamp: Date.now()
  });

  setTimeout(() => {
    if (autonomousBehavior.currentTask === 'explore_area') {
      autonomousBehavior.currentTask = null;
    }
  }, 30000); // Explore for 30 seconds
}

function gatherNearbyResources() {
  if (!bot?.entity) return;

  // Look for valuable blocks nearby
  const blocks = bot.findBlocks({
    matching: (block) => {
      return autonomousBehavior.resourceTargets.some(target => 
        block.name.includes(target.replace('_', ''))
      );
    },
    maxDistance: 20,
    count: 5
  });

  if (blocks.length > 0) {
    const targetBlock = blocks[0];
    console.log(`[AUTONOMOUS] Gathering resource at ${targetBlock}`);
    bot.pathfinder.setGoal(new GoalNear(targetBlock.x, targetBlock.y, targetBlock.z, 1));

    setTimeout(() => {
      if (bot.blockAt(targetBlock)) {
        bot.dig(bot.blockAt(targetBlock)).catch(err => {
          console.log('[AUTONOMOUS] Mining failed:', err.message);
        });
      }
      autonomousBehavior.currentTask = null;
    }, 10000);
  } else {
    autonomousBehavior.currentTask = null;
  }
}

function findNearbyPlayers() {
  const players = Object.values(bot.players).filter(player => 
    player.entity && player.username !== bot.username
  );

  if (players.length > 0) {
    const nearestPlayer = players[0];
    const pos = nearestPlayer.entity.position;
    console.log(`[AUTONOMOUS] Moving towards player ${nearestPlayer.username}`);
    bot.pathfinder.setGoal(new GoalNear(pos.x, pos.y, pos.z, 5));

    setTimeout(() => {
      bot.chat(`Hi ${nearestPlayer.username}! I'm autonomously patrolling. Need any help?`);
      autonomousBehavior.currentTask = null;
    }, 15000);
  } else {
    autonomousBehavior.currentTask = null;
  }
}

function patrolArea() {
  if (!autonomousBehavior.homePosition && bot?.entity) {
    autonomousBehavior.homePosition = {
      x: Math.floor(bot.entity.position.x),
      y: Math.floor(bot.entity.position.y),
      z: Math.floor(bot.entity.position.z)
    };
  }

  if (autonomousBehavior.homePosition) {
    const patrolPoints = [
      { x: autonomousBehavior.homePosition.x + 10, z: autonomousBehavior.homePosition.z },
      { x: autonomousBehavior.homePosition.x, z: autonomousBehavior.homePosition.z + 10 },
      { x: autonomousBehavior.homePosition.x - 10, z: autonomousBehavior.homePosition.z },
      { x: autonomousBehavior.homePosition.x, z: autonomousBehavior.homePosition.z - 10 }
    ];

    const randomPoint = patrolPoints[Math.floor(Math.random() * patrolPoints.length)];
    console.log(`[AUTONOMOUS] Patrolling to ${randomPoint.x}, ${randomPoint.z}`);
    bot.pathfinder.setGoal(new GoalBlock(randomPoint.x, autonomousBehavior.homePosition.y, randomPoint.z));

    setTimeout(() => {
      autonomousBehavior.currentTask = null;
    }, 20000);
  }
}

function findShelter() {
  // Look for safe areas or build simple shelter
  console.log('[AUTONOMOUS] Looking for shelter due to low health');

  // Try to find a cave or overhang
  const blocks = bot.findBlocks({
    matching: (block) => block.name === 'air',
    maxDistance: 15,
    count: 10
  });

  if (blocks.length > 0) {
    const shelterSpot = blocks[0];
    bot.pathfinder.setGoal(new GoalBlock(shelterSpot.x, shelterSpot.y, shelterSpot.z));
    bot.chat("Finding shelter - health is low!");

    setTimeout(() => {
      autonomousBehavior.currentTask = null;
    }, 15000);
  }
}

app.get('/', (req, res) => {
  res.send('Advanced Autonomous Minecraft Bot - Online and Independent!');
});

app.listen(8000, () => {
  console.log('Server started on port 8000');
});

// Enhanced keep-alive with error handling
setInterval(() => {
  try {
    const https = require('https');
    const http = require('http');

    const replUrl = `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
    const client = replUrl.startsWith('https://') ? https : http;

    client.get(replUrl, (res) => {
      console.log(`Keep-alive ping sent. Status: ${res.statusCode}`);
    }).on('error', (err) => {
      console.log('Keep-alive ping failed:', err.message);
    });
  } catch (error) {
    console.log('Keep-alive error:', error.message);
  }
}, 5 * 60 * 1000);

function createBot() {
   console.log('\x1b[36m[DEBUG] Attempting to connect to server...', '\x1b[0m');
   console.log(`\x1b[36m[DEBUG] Server: ${config.server.ip}:${config.server.port}`, '\x1b[0m');
   console.log(`\x1b[36m[DEBUG] Username: ${config['bot-account']['username']}`, '\x1b[0m');
   console.log(`\x1b[36m[DEBUG] Version: ${config.server.version}`, '\x1b[0m');

   const bot = mineflayer.createBot({
      username: config['bot-account']['username'],
      password: config['bot-account']['password'],
      auth: config['bot-account']['type'],
      host: config.server.ip,
      port: config.server.port,
      version: config.server.version,
      connectTimeout: 20000,
   });

   // Make bot globally accessible
   global.bot = bot;

   bot.loadPlugin(pathfinder);
   const mcData = require('minecraft-data')(bot.version);
   const defaultMove = new Movements(bot, mcData);
   defaultMove.canDig = false; // Disable digging to prevent random block breaking
   bot.pathfinder.setMovements(defaultMove);
   bot.settings.colorsEnabled = false;

   let pendingPromise = Promise.resolve();

   function sendRegister(password) {
      return new Promise((resolve, reject) => {
         bot.chat(`/register ${password} ${password}`);
         console.log(`[Auth] Sent /register command.`);

         const timeout = setTimeout(() => {
            reject('Registration timeout');
         }, 10000);

         bot.once('chat', (username, message) => {
            clearTimeout(timeout);
            console.log(`[ChatLog] <${username}> ${message}`);

            if (message.includes('successfully registered') || message.includes('already registered')) {
               console.log('[INFO] Registration successful/confirmed.');
               resolve();
            } else {
               reject(`Registration failed: ${message}`);
            }
         });
      });
   }

   function sendLogin(password) {
      return new Promise((resolve, reject) => {
         bot.chat(`/login ${password}`);
         console.log(`[Auth] Sent /login command.`);

         const timeout = setTimeout(() => {
            reject('Login timeout');
         }, 10000);

         bot.once('chat', (username, message) => {
            clearTimeout(timeout);
            console.log(`[ChatLog] <${username}> ${message}`);

            if (message.includes('successfully logged in')) {
               console.log('[INFO] Login successful.');
               resolve();
            } else {
               reject(`Login failed: ${message}`);
            }
         });
      });
   }

   bot.once('spawn', () => {
      console.log('\x1b[33m[AfkBot] Bot joined the server', '\x1b[0m');
      console.log('\x1b[36m[AI] Advanced autonomous systems activated!', '\x1b[0m');

      // Initialize autonomous behavior
      setTimeout(() => {
        autonomousBehavior.homePosition = {
          x: Math.floor(bot.entity.position.x),
          y: Math.floor(bot.entity.position.y),
          z: Math.floor(bot.entity.position.z)
        };
        console.log('[AUTONOMOUS] Home position set:', autonomousBehavior.homePosition);
      }, 2000);

      if (config.utils['auto-auth'].enabled) {
         console.log('[INFO] Started auto-auth module');
         const password = config.utils['auto-auth'].password;

         pendingPromise = pendingPromise
            .then(() => sendRegister(password))
            .then(() => sendLogin(password))
            .catch(error => console.error('[ERROR]', error));
      }

      if (config.utils['chat-messages'].enabled) {
         console.log('[INFO] Started enhanced chat-messages module');
         const messages = config.utils['chat-messages']['messages'];

         if (config.utils['chat-messages'].repeat) {
            const delay = config.utils['chat-messages']['repeat-delay'];
            let i = 0;

            let msg_timer = setInterval(() => {
               // Add autonomous context to messages
               const autonomousStatus = autonomousBehavior.currentTask ? 
                 ` (Currently: ${autonomousBehavior.currentTask})` : '';
               bot.chat(`${messages[i]}${autonomousStatus}`);

               if (i + 1 === messages.length) {
                  i = 0;
               } else {
                  i++;
               }
            }, delay * 1000);
         } else {
            messages.forEach((msg) => {
               bot.chat(msg);
            });
         }
      }

      startCombatSystem();
      console.log('[INFO] Enhanced combat system initialized');

      // Start autonomous behavior system
      startAutonomousSystem();

      if (config.utils['anti-afk'].enabled) {
         console.log('[INFO] Started ultra-active anti-afk with autonomous behavior');
         startEnhancedAntiAFK();
      }
   });

   // Autonomous behavior system
   function startAutonomousSystem() {
     const autonomousInterval = setInterval(() => {
       try {
         makeAutonomousDecision();
         updateBotGoals();
       } catch (error) {
         console.log('[AUTONOMOUS] Error in decision making:', error.message);
       }
     }, 5000); // Make decisions every 5 seconds

     bot.on('end', () => {
       clearInterval(autonomousInterval);
     });
   }

   function updateBotGoals() {
     // Dynamic goal updating based on game state
     const nearbyPlayers = Object.values(bot.players).filter(p => 
       p.entity && p.username !== bot.username
     );

     if (nearbyPlayers.length > 0 && botPersonality.currentGoal !== 'help_players') {
       botPersonality.currentGoal = 'help_players';
       console.log('[AUTONOMOUS] Switching goal to help_players');
     } else if (nearbyPlayers.length === 0 && bot.health > 15) {
       botPersonality.currentGoal = 'explore';
       console.log('[AUTONOMOUS] Switching goal to explore');
     }
   }

   function startEnhancedAntiAFK() {
     let circleIndex = 0;
     let centerX, centerZ;
     let lastActivity = Date.now();

     setTimeout(() => {
        centerX = Math.floor(bot.entity.position.x);
        centerZ = Math.floor(bot.entity.position.z);

        const circlePoints = [
           { x: centerX + 3, z: centerZ },     
           { x: centerX + 2, z: centerZ + 2 }, 
           { x: centerX, z: centerZ + 3 },     
           { x: centerX - 2, z: centerZ + 2 }, 
           { x: centerX - 3, z: centerZ },     
           { x: centerX - 2, z: centerZ - 2 }, 
           { x: centerX, z: centerZ - 3 },     
           { x: centerX + 2, z: centerZ - 2 }  
        ];

        function performEnhancedActivity() {
           if (!bot.entity) return;

           // Only do anti-AFK if not doing autonomous tasks
           if (!autonomousBehavior.currentTask) {
             const activities = [
                () => {
                   const targetPoint = circlePoints[circleIndex];
                   const targetY = Math.floor(bot.entity.position.y);
                   console.log(`[AFK] Autonomous patrol point ${circleIndex + 1}/8`);
                   bot.pathfinder.setMovements(defaultMove);
                   bot.pathfinder.setGoal(new GoalBlock(targetPoint.x, targetY, targetPoint.z));
                   circleIndex = (circleIndex + 1) % circlePoints.length;
                },
                () => {
                   console.log('[AFK] Autonomous jump');
                   bot.setControlState('jump', true);
                   setTimeout(() => bot.setControlState('jump', false), 300);
                },
                () => {
                   console.log('[AFK] Autonomous observation');
                   const yawChange = (Math.random() - 0.5) * 4;
                   bot.look(bot.entity.yaw + yawChange, bot.entity.pitch);
                }
             ];

             const activity = activities[Math.floor(Math.random() * activities.length)];
             activity();
           }

           lastActivity = Date.now();
        }

        const mainInterval = setInterval(() => {
           if (bot.entity) {
              performEnhancedActivity();
           }
        }, 2000); // Less frequent since we have autonomous behavior

        bot.on('end', () => {
           clearInterval(mainInterval);
        });

     }, 1000);
   }

   // Combat System Variables
   let isInCombat = false;
   let combatTarget = null;
   let combatMode = 'defensive';
   let lastAttackTime = 0;
   let autoAttack = true;
   let combatRadius = 10;
   let healthThreshold = 8;

   // Make combat state accessible to autonomous system
   bot.isInCombat = false;

   function startCombatSystem() {
      const combatInterval = setInterval(() => {
         try {
           if (!bot.entity || combatMode === 'peaceful') return;

           const nearbyEntities = Object.values(bot.entities).filter(entity => {
              if (!entity || !entity.position) return false;

              const distance = bot.entity.position.distanceTo(entity.position);
              return distance <= combatRadius && isHostile(entity);
           });

           if (bot.health < healthThreshold && isInCombat) {
              retreat();
              return;
           }

           if (autoAttack && nearbyEntities.length > 0 && !isInCombat) {
              const nearestEnemy = nearbyEntities.reduce((closest, entity) => {
                 const distToEntity = bot.entity.position.distanceTo(entity.position);
                 const distToClosest = closest ? bot.entity.position.distanceTo(closest.position) : Infinity;
                 return distToEntity < distToClosest ? entity : closest;
              });

              if (nearestEnemy) {
                 engageCombat(nearestEnemy);
              }
           }

           if (isInCombat && combatTarget) {
              continueCombat();
           }
         } catch (error) {
           console.log('[COMBAT] Error in combat system:', error.message);
         }
      }, 500);

      bot.on('end', () => {
         clearInterval(combatInterval);
      });
   }

   function isHostile(entity) {
      const hostileMobs = [
         'zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'witch',
         'pillager', 'vindicator', 'evoker', 'ravager', 'phantom', 'blaze',
         'ghast', 'magma_cube', 'slime', 'wither_skeleton', 'hoglin', 'piglin_brute'
      ];

      const mobName = entity.name ? entity.name.toLowerCase() : '';
      return hostileMobs.some(hostile => mobName.includes(hostile)) || 
             (entity.type === 'player' && combatMode === 'aggressive');
   }

   function engageCombat(target) {
      if (!target || !target.position) return;

      isInCombat = true;
      bot.isInCombat = true;
      combatTarget = target;
      console.log(`[COMBAT] Autonomously engaging ${target.name || target.type}!`);

      equipBestWeapon();
      continueCombat();
   }

   function continueCombat() {
      if (!combatTarget || !combatTarget.position || !bot.entity) {
         endCombat();
         return;
      }

      const distance = bot.entity.position.distanceTo(combatTarget.position);

      if (distance > combatRadius * 2) {
         endCombat();
         return;
      }

      if (distance > 3) {
         bot.pathfinder.setMovements(defaultMove);
         bot.pathfinder.setGoal(new GoalNear(
            combatTarget.position.x,
            combatTarget.position.y,
            combatTarget.position.z,
            1
         ));
      }

      if (distance <= 4 && Date.now() - lastAttackTime > 600) {
         performAttack();
      }

      try {
        bot.lookAt(combatTarget.position.offset(0, 1.6, 0));
      } catch (error) {
        console.log('[COMBAT] Look error:', error.message);
      }
   }

   function performAttack() {
      if (!combatTarget) return;

      try {
         bot.lookAt(combatTarget.position.offset(0, 1.6, 0));

         if (Math.random() < 0.3) {
            bot.setControlState('jump', true);
            setTimeout(() => {
               bot.setControlState('jump', false);
               bot.attack(combatTarget);
               console.log('[COMBAT] Critical attack!');
            }, 100);
         } else {
            bot.attack(combatTarget);
            console.log('[COMBAT] Attack!');
         }

         lastAttackTime = Date.now();

         if (Math.random() < 0.4) {
            performDodge();
         }

      } catch (error) {
         console.log('[COMBAT] Attack failed:', error.message);
      }
   }

   function performDodge() {
      const directions = ['forward', 'back', 'left', 'right'];
      const direction = directions[Math.floor(Math.random() * directions.length)];

      bot.setControlState(direction, true);
      bot.setControlState('sprint', true);

      setTimeout(() => {
         bot.setControlState(direction, false);
         bot.setControlState('sprint', false);
      }, 300);

      console.log('[COMBAT] Dodging!');
   }

   function retreat() {
      console.log('[COMBAT] Autonomously retreating due to low health!');
      isInCombat = false;
      bot.isInCombat = false;
      combatTarget = null;

      const retreatDistance = 20;
      const angle = Math.random() * Math.PI * 2;
      const retreatX = Math.floor(bot.entity.position.x + Math.cos(angle) * retreatDistance);
      const retreatZ = Math.floor(bot.entity.position.z + Math.sin(angle) * retreatDistance);
      const retreatY = Math.floor(bot.entity.position.y);

      bot.pathfinder.setMovements(defaultMove);
      bot.pathfinder.setGoal(new GoalBlock(retreatX, retreatY, retreatZ));

      bot.chat('Taking damage! Autonomously retreating to safety!');

      // Set autonomous task to find shelter
      setTimeout(() => {
        setAutonomousTask('find_shelter');
      }, 5000);
   }

   function endCombat() {
      if (isInCombat) {
         console.log('[COMBAT] Combat ended autonomously');
         bot.chat('Combat finished! Resuming autonomous activities.');
      }
      isInCombat = false;
      bot.isInCombat = false;
      combatTarget = null;
      bot.pathfinder.setGoal(null);
   }

   function equipBestWeapon() {
      const weapons = ['diamond_sword', 'iron_sword', 'stone_sword', 'wooden_sword', 'diamond_axe', 'iron_axe'];

      for (const weapon of weapons) {
         const item = bot.inventory.items().find(item => item.name.includes(weapon));
         if (item) {
            try {
              bot.equip(item, 'hand');
              console.log(`[COMBAT] Equipped ${item.name}`);
              return;
            } catch (error) {
              console.log('[COMBAT] Equip failed:', error.message);
            }
         }
      }
   }

   bot.on('entityHurt', (entity) => {
      if (entity === bot.entity) {
         console.log(`[COMBAT] Taking damage! Health: ${bot.health}`);

         if (combatMode === 'defensive' && !isInCombat) {
            const nearbyHostiles = Object.values(bot.entities).filter(e => {
               if (!e || !e.position) return false;
               const distance = bot.entity.position.distanceTo(e.position);
               return distance <= 8 && isHostile(e);
            });

            if (nearbyHostiles.length > 0) {
               engageCombat(nearbyHostiles[0]);
            }
         }
      }
   });

   bot.on('entityDead', (entity) => {
      if (entity === combatTarget) {
         bot.chat(`Autonomously defeated ${entity.name || entity.type}!`);
         endCombat();
      }
   });

   // Enhanced Command and Chat System
   bot.on('chat', async (username, message) => {
      if (username !== 'helperXpl') return;

      if (config.utils['chat-log']) {
         console.log(`[ChatLog] <${username}> ${message}`);
      }

      if (username === bot.username || username === 'Server' || !username) {
         return;
      }

      const msg = message.toLowerCase().trim();

      if (msg.startsWith('!')) {
         const [command, ...args] = msg.slice(1).split(' ');
         await handleCommand(username, command, args);
         return;
      }

      const shouldRespond = determineResponseProbability(msg, username, message);

      if (shouldRespond) {
         console.log(`[AI] Processing message from ${username}: ${message}`);

         try {
            const processedMessage = preprocessMessage(message, username);
            const response = await getGeminiResponse(processedMessage, username);

            const urgency = getMessageUrgency(msg);
            const delay = urgency === 'high' ? 500 : (urgency === 'medium' ? 1500 : 2000 + Math.random() * 1000);

            setTimeout(() => {
               bot.chat(response);
               console.log(`[AI] Responded to ${username}: ${response}`);
            }, delay);

         } catch (error) {
            console.log('[AI] Failed to generate response:', error.message);
            setTimeout(() => {
              bot.chat(getBackupResponse(message, username));
            }, 1000);
         }
      }

      function determineResponseProbability(msg, username, originalMessage) {
        let score = 0;

        if (msg.includes('afkbot') || msg.includes('bot')) score += 0.9;
        if (msg.includes('?') || msg.startsWith('what') || msg.startsWith('how')) score += 0.8;
        if (msg.includes('hi') || msg.includes('hello') || msg.includes('hey')) score += 0.6;
        if (msg.includes('help') || msg.includes('can you')) score += 0.8;

        const minecraftTerms = ['diamond', 'mine', 'build', 'craft', 'block', 'mob'];
        if (minecraftTerms.some(term => msg.includes(term))) score += 0.5;

        if (conversationHistory.has(username)) {
          score += 0.3;
        }

        score += Math.random() * 0.2;

        return score > 0.6;
      }

      function preprocessMessage(message, username) {
        let contextualMessage = message;

        const hour = new Date().getHours();
        if (hour < 6) contextualMessage += " (night)";
        else if (hour < 12) contextualMessage += " (morning)";
        else if (hour < 18) contextualMessage += " (afternoon)";
        else contextualMessage += " (evening)";

        if (isInCombat) contextualMessage += " (I'm fighting)";
        if (autonomousBehavior.currentTask) contextualMessage += ` (I'm ${autonomousBehavior.currentTask})`;

        return contextualMessage;
      }

      function getMessageUrgency(msg) {
        if (msg.includes('help') || msg.includes('urgent') || msg.includes('emergency')) {
          return 'high';
        } else if (msg.includes('?') || msg.includes('how')) {
          return 'medium';
        }
        return 'low';
      }
   });

   async function handleCommand(username, command, args) {
      console.log(`[CMD] ${username} used command: !${command} ${args.join(' ')}`);

      try {
         switch (command) {
            case 'help':
               bot.chat('Enhanced Commands: !follow, !stop, !come, !goto, !dig, !jump, !status, !chat');
               setTimeout(() => {
                  bot.chat('Autonomous: !auto <on/off>, !goal <explore/help/gather>, !tasks, !autonomous');
               }, 1000);
               setTimeout(() => {
                  bot.chat('Combat: !fight, !guard, !peaceful, !aggressive, !retreat, !weapon');
               }, 2000);
               break;

            case 'follow':
               if (args[0]) {
                  // Find player with case-insensitive matching
                  const targetName = args[0];
                  const playerNames = Object.keys(bot.players);
                  const actualPlayerName = playerNames.find(name => 
                     name.toLowerCase() === targetName.toLowerCase()
                  );

                  if (actualPlayerName) {
                     const target = bot.players[actualPlayerName];
                     if (target && target.entity) {
                        followPlayer(actualPlayerName);
                        autonomousBehavior.currentTask = `following_${actualPlayerName}`;
                        bot.chat(`Following ${actualPlayerName}! Autonomous mode adapted.`);
                     } else {
                        bot.chat(`Player ${actualPlayerName} is not in range or visible.`);
                     }
                  } else {
                     bot.chat(`Can't find player ${targetName}. Available players: ${playerNames.join(', ')}`);
                  }
               } else {
                  bot.chat('Usage: !follow <playername>');
               }
               break;

            case 'stop':
               bot.pathfinder.setGoal(null);
               autonomousBehavior.currentTask = null;
               bot.chat('Stopped all activities. Autonomous mode paused.');
               break;

            case 'come':
               const player = bot.players[username];
               if (player && player.entity) {
                  const pos = player.entity.position;
                  bot.pathfinder.setGoal(new GoalNear(pos.x, pos.y, pos.z, 2));
                  autonomousBehavior.currentTask = `coming_to_${username}`;
                  bot.chat(`Coming to ${username}! Overriding autonomous behavior.`);
               }
               break;

            case 'goto':
               if (args.length >= 3) {
                  const x = parseInt(args[0]);
                  const y = parseInt(args[1]);
                  const z = parseInt(args[2]);
                  if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
                     bot.pathfinder.setGoal(new GoalBlock(x, y, z));
                     autonomousBehavior.currentTask = `going_to_${x}_${y}_${z}`;
                     bot.chat(`Going to ${x}, ${y}, ${z} autonomously`);
                  } else {
                     bot.chat('Invalid coordinates!');
                  }
               } else {
                  bot.chat('Usage: !goto <x> <y> <z>');
               }
               break;

            case 'auto':
               if (args[0] === 'on') {
                  autonomousBehavior.enabled = true;
                  bot.chat('Autonomous behavior enabled! I will act independently.');
               } else if (args[0] === 'off') {
                  autonomousBehavior.enabled = false;
                  autonomousBehavior.currentTask = null;
                  bot.chat('Autonomous behavior disabled. Awaiting commands.');
               } else {
                  bot.chat(`Autonomous mode: ${autonomousBehavior.enabled ? 'ON' : 'OFF'}`);
               }
               break;

            case 'goal':
               if (args[0]) {
                  const validGoals = ['explore', 'help_players', 'gather_resources', 'build'];
                  if (validGoals.includes(args[0])) {
                     botPersonality.currentGoal = args[0];
                     bot.chat(`Goal set to: ${args[0]}. Adapting autonomous behavior.`);
                  } else {
                     bot.chat(`Valid goals: ${validGoals.join(', ')}`);
                  }
               } else {
                  bot.chat(`Current goal: ${botPersonality.currentGoal}`);
               }
               break;

            case 'tasks':
               bot.chat(`Current task: ${autonomousBehavior.currentTask || 'none'}`);
               setTimeout(() => {
                 bot.chat(`Goal: ${botPersonality.currentGoal}, Autonomy: ${autonomousBehavior.enabled ? 'ON' : 'OFF'}`);
               }, 1000);
               break;

            case 'autonomous':
               bot.chat(`Autonomous Status: ${autonomousBehavior.enabled ? 'ACTIVE' : 'INACTIVE'}`);
               setTimeout(() => {
                 bot.chat(`Current task: ${autonomousBehavior.currentTask || 'idle'}, Goal: ${botPersonality.currentGoal}`);
               }, 1000);
               setTimeout(() => {
                 bot.chat(`Explored areas: ${botPersonality.knowledge.exploredAreas.length}, Autonomy level: ${botPersonality.autonomyLevel}`);
               }, 2000);
               break;

            case 'dig':
               const blockInFront = bot.blockAtCursor(4);
               if (blockInFront) {
                  try {
                    bot.dig(blockInFront);
                    bot.chat(`Autonomously digging ${blockInFront.name}!`);
                  } catch (error) {
                    bot.chat('Cannot dig that block!');
                  }
               } else {
                  bot.chat('No block to dig!');
               }
               break;

            case 'jump':
               bot.setControlState('jump', true);
               setTimeout(() => bot.setControlState('jump', false), 300);
               bot.chat('Jumping autonomously!');
               break;

            case 'status':
               const health = bot.health;
               const food = bot.food;
               const pos = bot.entity.position;
               bot.chat(`Health: ${health}/20, Food: ${food}/20`);
               setTimeout(() => {
                 bot.chat(`Pos: ${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)}`);
               }, 1000);
               setTimeout(() => {
                 bot.chat(`Mode: ${autonomousBehavior.enabled ? 'Autonomous' : 'Manual'}, Task: ${autonomousBehavior.currentTask || 'none'}`);
               }, 2000);
               break;

            case 'chat':
               if (args.length > 0) {
                  const response = await getGeminiResponse(args.join(' '), username);
                  bot.chat(response);
               } else {
                  bot.chat('Usage: !chat <message>');
               }
               break;

            case 'guard':
               combatMode = 'defensive';
               autoAttack = true;
               bot.chat('Guard mode: Autonomous defense activated!');
               break;

            case 'peaceful':
               combatMode = 'peaceful';
               autoAttack = false;
               endCombat();
               bot.chat('Peaceful mode: No autonomous combat!');
               break;

            case 'aggressive':
               combatMode = 'aggressive';
               autoAttack = true;
               bot.chat('Aggressive mode: Autonomous attack activated!');
               break;

            case 'retreat':
               if (isInCombat) {
                  retreat();
               } else {
                  bot.chat('Not in combat. Cannot retreat.');
               }
               break;

            case 'weapon':
               equipBestWeapon();
               const currentWeapon = bot.heldItem;
               if (currentWeapon) {
                  bot.chat(`Equipped: ${currentWeapon.name}`);
               } else {
                  bot.chat('No weapon equipped!');
               }
               break;

            case 'combatinfo':
               bot.chat(`Combat mode: ${combatMode}, Auto-attack: ${autoAttack}, In combat: ${isInCombat}`);
               break;

            case 'analyze':
               const analysis = await analyzeEnvironment();
               bot.chat(analysis);
               break;

            case 'suggest':
               const suggestion = generateSmartSuggestion(username);
               bot.chat(suggestion);
               break;

            case 'learn':
              if (args.length > 0) {
                const knowledge = args.join(' ');

                if (!conversationHistory.has(username)) {
                  conversationHistory.set(username, []);
                }

                conversationHistory.get(username).push({
                  type: 'learning',
                  knowledge: knowledge,
                  timestamp: Date.now()
                });

                console.log(`[AI] Learned from ${username}: ${knowledge}`);
                bot.chat(`Thanks! I learned: ${knowledge}`);
              } else {
                bot.chat('Usage: !learn <something to teach me>');
              }
              break;

            case 'memory':
               const memories = getPlayerMemories(username);
               bot.chat(memories);
               break;

            case 'predict':
               const prediction = await predictPlayerNeeds(username);
               bot.chat(prediction);
               break;

            case 'smart':
               bot.chat(`AI Status: ${conversationHistory.size} players remembered, mood: ${botPersonality.mood}, activity: ${botPersonality.knowledge.currentActivity}`);
               break;

            default:
               const cmdSuggestion = suggestCommand(command);
               if (cmdSuggestion) {
                  bot.chat(`Unknown command: !${command}. Did you mean !${cmdSuggestion}?`);
               } else {
                  bot.chat(`Unknown command: !${command}. Type !help for commands.`);
               }
         }
      } catch (error) {
         console.log(`[CMD] Error executing command ${command}:`, error.message);
         bot.chat('Error executing command! Check console for details.');
      }
   }

   function followPlayer(playerName) {
      const followInterval = setInterval(() => {
         const target = bot.players[playerName];
         if (target && target.entity) {
            const pos = target.entity.position;
            const distance = bot.entity.position.distanceTo(pos);

            if (distance > 4) {
               bot.pathfinder.setGoal(new GoalNear(pos.x, pos.y, pos.z, 3));
            }
         } else {
            clearInterval(followInterval);
            autonomousBehavior.currentTask = null;
            bot.chat(`Lost track of ${playerName}. Resuming autonomous behavior.`);
         }
      }, 1000);

      setTimeout(() => {
         clearInterval(followInterval);
         autonomousBehavior.currentTask = null;
         bot.chat(`Stopped following ${playerName}. Resuming autonomous mode.`);
      }, 300000);
   }

    // Intelligent helper functions
   async function analyzeEnvironment() {
      const nearbyBlocks = [];
      const nearbyEntities = Object.values(bot.entities).slice(0, 5);
      const pos = bot.entity.position;

      // Simple environment analysis
      let analysis = `Pos: ${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}. `;

      if (nearbyEntities.length > 0) {
         analysis += `${nearbyEntities.length} entities nearby. `;
      }

      if (bot.health < 15) {
         analysis += "Low health detected! ";
      }

      if (isInCombat) {
         analysis += "Currently in combat! ";
      }

      return analysis || "Environment looks normal.";
   }

   function generateSmartSuggestion(username) {
      const suggestions = [
         "Try building a base near water for better resources!",
         "Mining at Y=11 gives best diamond chances!",
         "Use !follow to explore together safely!",
         "Set up farms for sustainable food supply!",
         "Create lighting to prevent mob spawns!",
         "Use !guard when mining for protection!"
      ];

      // Personalized suggestions based on conversation history
      if (conversationHistory.has(username)) {
         const history = conversationHistory.get(username);
         const recent = history.slice(-3);

         if (recent.some(h => h.message.includes('diamond'))) {
            return "For diamonds: Mine at Y=11, use iron pickaxe, watch for lava!";
         }
         if (recent.some(h => h.message.includes('build'))) {
            return "Building tip: Start with cobblestone foundation, then upgrade materials!";
         }
      }

      return suggestions[Math.floor(Math.random() * suggestions.length)];
   }

   function learnFromPlayer(username, knowledge) {
      if (!conversationHistory.has(username)) {
         conversationHistory.set(username, []);
      }

      // Store learned information
      conversationHistory.get(username).push({
         type: 'learning',
         knowledge: knowledge,
         timestamp: Date.now()
      });

      console.log(`[AI] Learned from ${username}: ${knowledge}`);
   }

   function getPlayerMemories(username) {
      if (!conversationHistory.has(username)) {
         return "I don't remember talking to you before!";
      }

      const history = conversationHistory.get(username);
      const memories = history.slice(-3);

      if (memories.length === 0) {
         return "No recent memories with you!";
      }

      return `I remember: ${memories.map(m => m.message || m.knowledge).slice(0, 2).join(', ')}...`;
   }

   async function predictPlayerNeeds(username) {
      if (!conversationHistory.has(username)) {
         return "I need to learn about you first! Chat with me more!";
      }

      const history = conversationHistory.get(username);
      const patterns = history.map(h => h.message?.toLowerCase() || '');

      // Simple pattern analysis
      if (patterns.some(p => p.includes('diamond') || p.includes('mine'))) {
         return "You might want mining help! Try !follow for underground exploration.";
      }
      if (patterns.some(p => p.includes('build') || p.includes('house'))) {
         return "Looks like you're building! Need materials or location help?";
      }
      if (patterns.some(p => p.includes('fight') || p.includes('mob'))) {
         return "Combat seems important to you! Use !guard for protection.";
      }

      return "You seem interested in general gameplay. Try !suggest for tips!";
   }

   function suggestCommand(wrongCommand) {
      const commands = ['help', 'follow', 'stop', 'come', 'goto', 'dig', 'jump', 'status', 'chat', 'fight', 'guard', 'peaceful', 'analyze', 'suggest','auto','goal','tasks','autonomous','retreat','weapon','combatinfo','learn', 'memory', 'predict','smart'];

      // Simple fuzzy matching for typos
      for (const cmd of commands) {
         if (levenshteinDistance(wrongCommand, cmd) <= 2) {
            return cmd;
         }
      }
      return null;
   }

   function levenshteinDistance(str1, str2) {
      const matrix = [];
      for (let i = 0; i <= str2.length; i++) {
         matrix[i] = [i];
      }
      for (let j = 0; j <= str1.length; j++) {
         matrix[0][j] = j;
      }
      for (let i = 1; i <= str2.length; i++) {
         for (let j = 1; j <= str1.length; j++) {
            if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
               matrix[i][j] = matrix[i - 1][j - 1];
            } else {
               matrix[i][j] = Math.min(
                  matrix[i - 1][j - 1] + 1,
                  matrix[i][j - 1] + 1,
                  matrix[i - 1][j] + 1
               );
            }
         }
      }
      return matrix[str2.length][str1.length];
   }

   bot.on('goal_reached', () => {
      console.log(`[AUTONOMOUS] Reached destination: ${bot.entity.position}`);

      // Complete current task
      if (autonomousBehavior.currentTask) {
        console.log(`[AUTONOMOUS] Completed task: ${autonomousBehavior.currentTask}`);
        autonomousBehavior.currentTask = null;
      }
   });

   bot.on('death', () => {
      console.log(`[AfkBot] Died and respawned. Resetting autonomous behavior.`);
      autonomousBehavior.currentTask = null;
      isInCombat = false;
      combatTarget = null;
   });

   if (config.utils['auto-reconnect']) {
      bot.on('end', () => {
         console.log('[INFO] Connection ended. Auto-reconnecting...');
         setTimeout(() => {
            createBot();
         }, config.utils['auto-recconect-delay']);
      });
   }

   bot.on('kicked', (reason) =>
      console.log(`[AfkBot] Kicked: ${reason}`)
   );

   bot.on('error', (err) => {
      console.log(`[ERROR] ${err.message}`);
      console.log(`[ERROR] Code: ${err.code}`);
   });

   bot.on('login', () => {
      console.log('[INFO] Advanced autonomous bot logged in successfully!');
   });

   bot.on('connect', () => {
      console.log('[INFO] Connected to server with enhanced capabilities!');
   });

   bot.on('disconnect', (packet) => {
      console.log(`[INFO] Disconnected: ${packet.reason}`);
   });

   setTimeout(() => {
      if (!bot.player) {
         console.log('[WARNING] Connection timeout after 30 seconds.');
      }
   }, 30000);

  // Automatic eating function
  function eatFood() {
    const foodItems = ['cooked_beef', 'cooked_porkchop', 'bread', 'cooked_chicken', 'cooked_mutton'];
    for (const food of foodItems) {
      const item = bot.inventory.items().find(item => item.name.includes(food));
      if (item) {
        try {
          bot.equip(item, 'hand', err => {
            if (err) console.error(`[HEALTH] Error equipping ${item.name}: ${err.message}`);
            bot.consume(err => {
              if (err) console.error(`[HEALTH] Error consuming ${item.name}: ${err.message}`);
              else console.log(`[HEALTH] Consumed ${item.name} to restore health.`);
            });
          });
          return true;
        } catch (error) {
          console.error(`[HEALTH] Failed to eat: ${error.message}`);
        }
      }
    }
    return false;
  }

  // Automatic armor equip function
  function equipBestArmor() {
    const armorSlots = {
      head: ['diamond_helmet', 'iron_helmet', 'chainmail_helmet', 'golden_helmet', 'leather_helmet'],
      chest: ['diamond_chestplate', 'iron_chestplate', 'chainmail_chestplate', 'golden_chestplate', 'leather_chestplate'],
      legs: ['diamond_leggings', 'iron_leggings', 'chainmail_leggings', 'golden_leggings', 'leather_leggings'],
      feet: ['diamond_boots', 'iron_boots', 'chainmail_boots', 'golden_boots', 'leather_boots']
    };

    for (const [slot, items] of Object.entries(armorSlots)) {
      for (const item of items) {
        const armor = bot.inventory.items().find(i => i.name.includes(item));
        if (armor) {
          try {
            bot.equip(armor, slot, err => {
              if (err) console.error(`[ARMOR] Error equipping ${item}: ${err.message}`);
              else console.log(`[ARMOR] Equipped ${item} on ${slot}.`);
            });
            break;
          } catch (error) {
            console.error(`[ARMOR] Failed to equip armor: ${error.message}`);
          }
        }
      }
    }
  }

  // Command to handle wearing armor or eating food
  bot.on('chat', (username, message) => {
    if (message === '!wear armour') {
      bot.chat("Equipping best armour!");
      equipBestArmor(); // Function you already have to equip the best available armor
    }

    if (message === '!eat') {
      bot.chat("Trying to eat food...");
      if (!eatFood()) {
        bot.chat("No food available to consume!");
      }
    }
  });
}

createBot();