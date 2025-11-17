const fs = require('fs');
const http = require('http');
const commander = require('commander');
const path = require('path');
const express = require('express');
const multer = require('multer');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const program = commander.program;

program
    .requiredOption('-h, --host <host>', 'server address')
    .requiredOption('-p, --port <port>', 'server port')
    .requiredOption('-c, --cache <cache>', 'path to cache directory');

program.parse();
const options = program.opts();
if (!fs.existsSync(options.cache)) {
    fs.mkdirSync(options.cache, { 
        recursive: true 
    });
}

const app = express();
const server = http.createServer(app);
let inventory = {};

let nextid = 1;
function genid() {
    return (nextid++).toString();
}

app.use(express.json());
app.use(express.urlencoded({ 
    extended: true 
}));
const cachepath = '/' + path.basename(options.cache);
app.use(cachepath, express.static(options.cache));
app.use(express.static('Forms'));
const storage = multer.diskStorage({
    destination: function (request, file, callback) {
        callback(null, options.cache);
    },
    filename: function (request, file, callback) {
        let id;
        if (request.params && request.params.id) {
            id = request.params.id;
        } else {
            id = genid();
            request.generatedid = id;
        }
        const newFile = id + path.extname(file.originalname);
        request.generatedfile = newFile; 
        callback(null, newFile);
    }
});

const upload = multer({ storage: storage });

const swaggerOptions = {
    definition: {
        swagger: '2.0',
        info: {
            title: 'Inventory API',
            version: '1.0.0',
            description: 'API для управління інвентарем',
        },
    },
    apis: ['./main.js'],
};
const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Реєстрація нового елемента інвентаря
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: formData
 *         name: inventory_name
 *         required: true
 *         type: string
 *         description: Назва елемента
 *       - in: formData
 *         name: description
 *         type: string
 *         description: Опис елемента
 *       - in: formData
 *         name: photo
 *         required: true
 *         type: file
 *         description: Фото елемента
 *     responses:
 *       201:
 *         description: Елемент створено
 *       400:
 *         description: Помилка вхідних даних
 */
app.post('/register', upload.single('photo'), function (request, response) {
    const inventory_name = request.body.inventory_name;
    const description = request.body.description || '';
    if (!inventory_name) {
        return response.status(400).send('Missing inventory_name');
    }
    if (!request.file) {
        return response.status(400).send('Missing photo file');
    }
    const newid = request.generatedid;
    const newitem = {
        id: newid,
        inventory_name: inventory_name,
        description: description,
        photourl: cachepath + '/' + request.file.filename,
        photofilename: request.file.filename
    };
    inventory[newid] = newitem;
    response.status(201).json(newitem);
});

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Отримання всіх елементів інвентаря
 *     responses:
 *       200:
 *         description: Список елементів
 */
app.get('/inventory', function (request, response) {
    const items =Object.values(inventory);
    response.status(200).json(items);
});

/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: Отримання елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *     responses:
 *       200:
 *         description: Елемент знайдено
 *       404:
 *         description: Елемент не знайдено
 */
app.get('/inventory/:id', function (request, response) {
    const id = request.params.id;
    if (!inventory[id]) {
        return response.status(404).send('Not found');
    }
    response.status(200).json(inventory[id]);
});

/**
 * @swagger
 * /inventory/{id}:
 *   put:
 *     summary: Оновлення елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *       - in: body
 *         name: body
 *         schema:
 *           type: object
 *           properties:
 *             inventory_name:
 *               type: string
 *             description:
 *               type: string
 *     responses:
 *       200:
 *         description: Елемент оновлено
 *       404:
 *         description: Елемент не знайдено
 *       400:
 *         description: Помилка вхідних даних
 */
app.put('/inventory/:id', function (request, response) {
    const id = request.params.id;
    if (!inventory[id]) {
        return response.status(404).send('Not found');
    }
    const inventory_name = request.body.inventory_name;
    const description = request.body.description;
    if (!inventory_name && description === undefined) {
        return response.status(400).send('Missing inventory_name or description');
    }
    const item = inventory[id];
    if (inventory_name !== undefined) {
        item.inventory_name = inventory_name;
    }
    if (description !== undefined) {
        item.description = description;
    }
    response.status(200).json(item);
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: Отримання фото елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *     responses:
 *       200:
 *         description: Фото знайдено
 *       404:
 *         description: Елемент або фото не знайдено
 */
app.get('/inventory/:id/photo', async function (request, response) {
    const id = request.params.id;
    if (!inventory[id]) {
        return response.status(404).send('Not found');
    }
    const item = inventory[id];
    const photoPath = path.resolve(options.cache, item.photofilename);
    try {
        await fs.promises.access(photoPath);
        response.status(200).header('Content-Type', 'image/jpeg');
        response.sendFile(photoPath);
    } catch {
        return response.status(404).send('Photo not found');
    }
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   put:
 *     summary: Оновлення фото елемента інвентаря за ID
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *       - in: formData
 *         name: photo
 *         required: true
 *         type: file
 *         description: Нове фото
 *     responses:
 *       200:
 *         description: Фото оновлено
 *       404:
 *         description: Елемент не знайдено
 *       400:
 *         description: Помилка вхідних даних
 */
app.put('/inventory/:id/photo', upload.single('photo'), function (request, response) {
    const id = request.params.id;
    if (!inventory[id]) {
        return response.status(404).send('Not found');
    }
    if (!request.file) {
        return response.status(400).send('Missing photo file');
    }
    const item = inventory[id];
    item.photourl = cachepath + '/' + request.file.filename;
    item.photofilename = request.file.filename;
    response.status(200).json(item);
});

/**
 * @swagger
 * /inventory/{id}:
 *   delete:
 *     summary: Видалення елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *     responses:
 *       200:
 *         description: Елемент видалено
 *       404:
 *         description: Елемент не знайдено
 */
app.delete('/inventory/:id', async function (request, response) {
    const id = request.params.id;
    if (!inventory[id]) {
        return response.status(404).send('Not found');
    }
    const item = inventory[id];
    if (item.photofilename) {
        const photoPath = path.join(options.cache, item.photofilename);
        try {
            await fs.promises.unlink(photoPath);
        } catch (err) {
            console.error(`Error deleting photo file: ${err.message}: ${photoPath}`);
        }
    }
    delete inventory[id];
    response.status(200).send('Deleted');
});

/**
 * @swagger
 * /search:
 *   post:
 *     summary: Пошук елемента інвентаря за ID
 *     parameters:
 *       - in: body
 *         name: body
 *         schema:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *               required: true
 *             includePhoto:
 *               type: string
 *               enum: [on]
 *     responses:
 *       200:
 *         description: Результат пошуку
 *       404:
 *         description: Елемент не знайдено
 */
app.post('/search', function (request, response) {
    const id = request.body.id;
    const includePhoto = request.body.includePhoto === 'on';
    if (!inventory[id]) {
        return response.status(404).send('Not found');
    }
    const item = inventory[id];
    if (!item.photofilename) {
        return response.status(404).send('Not found');
    }
    let description = item.description;
    if (includePhoto && item.photourl) {
        if (description) {
            description += ' ';
        }
        description += 'Photo: ' + item.photourl;
    }
    const result = {
        id: item.id,
        inventory_name: item.inventory_name,
        description: description
    };
    response.json(result);
});

app.use(function (request, response) {
    response.status(405).send('Method Not Allowed');
});

server.listen(options.port, options.host, function () {
    console.log(`Server running at http://${options.host}:${options.port}/`);
});