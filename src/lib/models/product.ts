import mongoose from 'mongoose';

const productSchema = new mongoose.Schema({
  // The product data (.db/db.json, loaded by scripts/migrate-data.ts) uses
  // the padded product number as _id, for example "0000000001", the same
  // value as originalId. Declare _id as a String: with the default ObjectId
  // type, Mongoose cannot read these ids and leaves _id out of every API
  // response, which breaks product links, the cart and the wishlist.
  _id: {
    type: String
  },
  originalId: {
    type: String,
    required: true,
    unique: true
  },
  title: { 
    type: String, 
    required: true 
  },
  description: { 
    type: String, 
    required: true 
  },
  price: { 
    type: Number, 
    required: true 
  },
  oldPrice: { 
    type: Number 
  },
  categories: [{ 
    type: String 
  }],
  // Books only
  authors: [{
    type: String
  }],
  image: [{ 
    type: String 
  }],
  rating: { 
    type: Number, 
    default: 0 
  },
  sales: {
    type: Number,
    default: 0
  },
  amount: { 
    type: Number, 
    required: true 
  },
  shop_category: { 
    type: String, 
    required: true 
  },
  unit_of_measure: { 
    type: String 
  },
  colors: [{ 
    type: String 
  }],
  sizes: [{ 
    type: String 
  }]
}, {
  timestamps: true
});

// New products (created through the admin API) get the same _id as originalId
productSchema.pre('validate', function (next) {
  if (this._id == null) {
    this._id = this.originalId;
  }
  next();
});

export default mongoose.models.Product || mongoose.model('Product', productSchema);
