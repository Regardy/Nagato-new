FROM node:26

# Set working directory
WORKDIR /usr/src/app

# Copy the lockfile and install configuration for reproducible installs.
COPY package.json package-lock.json .npmrc ./
RUN npm ci

# Install system dependencies
RUN apt-get update && \
    apt-get install -y ffmpeg imagemagick webp && \
    apt-get upgrade -y && \
    rm -rf /var/lib/apt/lists/*

# Copy the rest of the application files
COPY . .

# Expose the required port
EXPOSE 3000

# Command to run the application
CMD ["node", "index.js"]
