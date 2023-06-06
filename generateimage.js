const { MessageAttachment } = require('discord.js');
const { generateImage, base64ToBuffer } = require('../features/ai_tools/stable_diffusion');
const AWS = require('aws-sdk');
const Danbooru = require('danbooru');

// Configure AWS credentials and Danbooru
AWS.config.update({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: 'us-east-1', // Or specify the region your S3 bucket is in
});
const s3 = new AWS.S3();
const booru = new Danbooru();

// Store the image in the S3 bucket
async function storeImageInS3(imageBuffer, fileName, metadata) {
  const params = {
    Bucket: process.env.S3_BUCKET_NAME,
    Key: fileName,
    Body: imageBuffer,
    ContentType: 'image/png',
    Metadata: metadata,
  };

  return new Promise((resolve, reject) => {
    s3.upload(params, (err, data) => {
      if (err) {
        console.error('Error uploading image to S3', err);
        reject(err);
      } else {
        resolve(data.Location); // Return the uploaded image URL
      }
    });
  });
}

// Get image tags using Danbooru's API
async function getImageTags(imageDataURL) {
  const imageSearchResults = await booru.iqdb(imageDataURL);
  const tags = imageSearchResults
    .map((result) => result.tags.match(/\S+/g))
    .flat()
    .filter((tag) => tag.length > 0);

  return tags;
}

module.exports = {
  name: 'generateimage',
  description: 'Generate an image from the given prompt using RunPod.io Stable Diffusion API',
  options: [
    {
      name: 'prompt',
      type: 'STRING',
      description: 'Input text prompt for the image generation',
      required: true,
    },
    {
      name: 'temperature',
      type: 'NUMBER',
      description: 'Randomness of the generated output image (default: 1.0)',
      required: false,
    },
    {
      name: 'seed',
      type: 'INTEGER',
      description: 'Seed to generate consistent output for the same input (optional)',
      required: false,
    },
    {
      name: 'num',
      type: 'INTEGER',
      description: 'Number of images to generate (default: 1)',
      required: false,
    },
  ],
  async execute(interaction) {
    const prompt = interaction.options.getString('prompt');
    const temperature = interaction.options.getNumber('temperature') || 1.0;
    const seed = interaction.options.getInteger('seed');
    const num = interaction.options.getInteger('num') || 1;

    try {
      const generatedImages = await generateImage(prompt, temperature, seed, num);
      const imageBuffer = base64ToBuffer(generatedImages[0].data);

      const fileName = `generated-image/${Date.now()}-${prompt}.png`;
      const metadata = {
        prompt,
        temperature: `${temperature}`,
        seed: seed ? `${seed}` : '',
        // Add other metadata like checkpoint, LORA, etc. if available
      };

      const imageURL = await storeImageInS3(imageBuffer, fileName, metadata);
      const imageTags = await getImageTags(imageURL);

      // Implement the logic to store the image in a specific folder based on the tags
      // Note that moving/renaming images in S3 may incur additional costs (PUT, COPY, POST or DELETE requests)

      await interaction.reply(`Your generated image: ${imageURL}`);
    } catch (error) {
      console.error(error);
      await interaction.reply('An error occurred while generating the image.');
    }
  },
};